// Glowleaf Creator Desk API: POST /desk/upload | /desk/inbound | /desk/tick
// Access: upload and the creator simulator are open (dashboard has no login); real inbound webhooks are svix-verified; tick needs the cron secret.
import * as XLSX from "npm:xlsx@0.18.5";
import { db, cors, json, send, startBatch, event, requireUser, handleReply, runTimers } from "../_shared/core.ts";
import { validateRoster } from "../_shared/validate.ts";
import { validationEmail } from "../_shared/templates.ts";

// POST multipart/form-data { file } from the dashboard (open access, no login).
// Validates the whole roster first; any problem -> manager is told, nobody is emailed.

async function upload(req: Request): Promise<Response> {
  const user = await requireUser(req); // optional: dashboard has no login

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json({ error: "Attach the roster as 'file'" }, 400);
  const filename = file.name || "roster.xlsx";

  let sheets: Record<string, Record<string, unknown>[]> = {};
  let issues: { where: string; problem: string }[] = [];
  try {
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true });
    sheets = Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: "" })]));
  } catch (_e) {
    issues = [{ where: "File", problem: "Could not be read as an Excel workbook (.xlsx)" }];
  }

  const v = issues.length ? null : validateRoster(sheets);
  if (!v || !v.ok) {
    const all = v ? v.issues : issues;
    const managers = v?.managerEmails ?? [];
    const { data: batch } = await db.from("batches").insert({
      filename, status: "rejected", errors: all, manager_emails: managers, created_by: user?.id ?? null,
    }).select("id").single();
    const m = validationEmail(filename, all);
    const recipients = managers.length ? managers : (user?.email ? [user.email] : []);
    for (const to of recipients) await send({ batch_id: batch!.id, kind: "validation_error", to, ...m, toCreator: false });
    await event(batch!.id, null, "rejected", { issues: all.length, notified: recipients });
    return json({ ok: false, batch_id: batch!.id, status: "rejected", issues: all, warnings: v?.warnings ?? [], notified: recipients, emails_to_creators: 0 });
  }

  const { data: batch, error } = await db.from("batches").insert({
    filename, status: "running", manager_emails: v.managerEmails, created_by: user?.id ?? null,
  }).select("id").single();
  if (error) return json({ error: error.message }, 500);
  const bid = batch!.id;

  const used = new Set(v.invitations.map((i) => i.creator_id));
  const { error: e1 } = await db.from("batch_creators").insert(
    v.creators.filter((c) => used.has(c.creator_id)).map((c) => ({ ...c, batch_id: bid })),
  );
  if (e1) return json({ error: e1.message }, 500);
  const { error: e2 } = await db.from("invitations").insert(v.invitations.map((i) => ({ ...i, batch_id: bid })));
  if (e2) return json({ error: e2.message }, 500);
  await event(bid, null, "uploaded", { invitations: v.invitations.length, creators: used.size });

  await startBatch(bid);
  const { data: invs } = await db.from("invitations").select("invite_id, state, outcome, offered_fee").eq("batch_id", bid).order("invite_id");
  return json({ ok: true, batch_id: bid, status: "running", invitations: v.invitations.length, warnings: v.warnings, invites: invs ?? [] });
}

// Receives creator replies.
//  (a) Resend inbound webhook (email.received), signature-verified with RESEND_WEBHOOK_SECRET
//  (b) Dashboard "creator simulator" for demos: { simulate: true, invitation_id, text }

async function verifySvix(req: Request, raw: string, secret: string) {
  const id = req.headers.get("svix-id"), ts = req.headers.get("svix-timestamp"), sig = req.headers.get("svix-signature");
  if (!id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${raw}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return sig.split(" ").some((s) => s.split(",")[1] === expected);
}

const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

async function inbound(req: Request): Promise<Response> {
  const raw = await req.text();
  let body: any; try { body = JSON.parse(raw); } catch { return json({ error: "Bad JSON" }, 400); }

  // (b) simulator
  if (body.simulate) {
    const { data: inv } = await db.from("invitations").select("id, invite_id, creator_id, batch_id").eq("id", body.invitation_id).single();
    if (!inv) return json({ error: "Unknown invitation" }, 404);
    const { data: cr } = await db.from("batch_creators").select("email").eq("batch_id", inv.batch_id).eq("creator_id", inv.creator_id).single();
    const d = await handleReply(inv.id, cr!.email, `Re: [${inv.invite_id}]`, String(body.text ?? ""), "simulator");
    return json({ ok: true, decision: d });
  }

  // (a) Resend inbound webhook
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  if (!secret || !(await verifySvix(req, raw, secret))) return json({ error: "Unverified webhook" }, 401);
  if (body.type !== "email.received") return json({ ok: true, ignored: body.type });
  const d = body.data ?? {};
  const from = addr(String(d.from ?? ""));
  const to: string[] = (d.to ?? []).map((t: string) => addr(t));
  const subject = String(d.subject ?? "");

  // Fetch the full body from Resend's received-email API
  let text = d.text ?? "";
  if (!text && d.email_id && Deno.env.get("RESEND_API_KEY")) {
    const r = await fetch(`https://api.resend.com/emails/receiving/${d.email_id}`, {
      headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}` },
    });
    if (r.ok) { const e = await r.json(); text = e.text ?? (e.html ?? "").replace(/<[^>]+>/g, " "); }
  }

  // Match: reply+TOKEN@ address first, then [INV-xxx] in subject + sender's email
  let invId: string | null = null;
  const token = to.map((t) => t.match(/^reply\+([a-f0-9]+)@/)?.[1]).find(Boolean);
  if (token) {
    const { data } = await db.from("invitations").select("id").eq("reply_token", token).maybeSingle();
    invId = data?.id ?? null;
  }
  if (!invId) {
    const tag = subject.match(/\[(INV-[A-Za-z0-9-]+)\]/i)?.[1]?.toUpperCase();
    if (tag) {
      const { data } = await db.from("invitations").select("id, batch_id, creator_id, created_at").eq("invite_id", tag).order("created_at", { ascending: false });
      for (const c of data ?? []) {
        const { data: cr } = await db.from("batch_creators").select("email").eq("batch_id", c.batch_id).eq("creator_id", c.creator_id).single();
        if (cr?.email === from) { invId = c.id; break; }
      }
    }
  }
  if (!invId) { await event(null, null, "unmatched_inbound", { from, subject }); return json({ ok: true, matched: false }); }

  // Only the invited creator can move their own deal
  const { data: inv } = await db.from("invitations").select("batch_id, creator_id").eq("id", invId).single();
  const { data: cr } = await db.from("batch_creators").select("email").eq("batch_id", inv!.batch_id).eq("creator_id", inv!.creator_id).single();
  if (cr?.email !== from) { await event(inv!.batch_id, invId, "foreign_sender", { from }); return json({ ok: true, matched: false }); }

  const dec = await handleReply(invId, from, subject, String(text), "email");
  return json({ ok: true, decision: dec });
}

// Called every minute by pg_cron. Sends due reminders, closes silent invitations, sends summaries.

async function tick(req: Request): Promise<Response> {
  const secret = req.headers.get("x-cron-secret") ?? "";
  const { data: ok } = await db.rpc("check_cron_secret", { s: secret });
  if (!ok) return json({ error: "Forbidden" }, 403);
  const r = await runTimers();
  return json({ ok: true, ...r });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  try {
    if (route === "upload") return await upload(req);
    if (route === "inbound") return await inbound(req);
    if (route === "tick") return await tick(req);
    return json({ error: "Not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
