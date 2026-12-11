// Glowleaf Creator Desk API: POST /desk/upload | /desk/inbound | /desk/tick
// Access: upload and the creator simulator are open (dashboard has no login); real inbound webhooks are svix-verified; tick needs the cron secret.
import * as XLSX from "npm:xlsx@0.18.5";
import { db, cors, json, send, startBatch, event, requireUser, handleReply, runTimers, isInternal, claimOutbox, ackOutbox } from "../_shared/core.ts";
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

  // (c) Real mailbox (Gmail via the Vercel mail worker), authenticated with the cron secret
  if (body.mail) {
    if (!(await isInternal(req))) return json({ error: "Forbidden" }, 403);
    const m = body.mail;
    return json(await routeMail({
      from: addr(String(m.from ?? "")),
      to: ([] as string[]).concat(m.to ?? []).map((t: string) => addr(t)),
      subject: String(m.subject ?? ""), text: String(m.text ?? ""),
      message_id: m.message_id ? String(m.message_id) : null,
      in_reply_to: m.in_reply_to ? String(m.in_reply_to) : null,
      references: ([] as string[]).concat(m.references ?? []).map(String),
    }, "email"));
  }

  // (a) Resend inbound webhook
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  if (!secret || !(await verifySvix(req, raw, secret))) return json({ error: "Unverified webhook" }, 401);
  if (body.type !== "email.received") return json({ ok: true, ignored: body.type });
  const d = body.data ?? {};
  let text = d.text ?? "";
  if (!text && d.email_id && Deno.env.get("RESEND_API_KEY")) {
    const r = await fetch(`https://api.resend.com/emails/receiving/${d.email_id}`, {
      headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}` },
    });
    if (r.ok) { const e = await r.json(); text = e.text ?? (e.html ?? "").replace(/<[^>]+>/g, " "); }
  }
  return json(await routeMail({
    from: addr(String(d.from ?? "")), to: (d.to ?? []).map((t: string) => addr(t)), subject: String(d.subject ?? ""),
    text: String(text), message_id: d.message_id ?? null, in_reply_to: null, references: [],
  }, "email"));
}

// "squad_1+cp1@x.co" and "squad_1@x.co" are the same mailbox.
const base = (e: string) => e.toLowerCase().replace(/\+[^@]*@/, "@");
const MANAGER_KINDS = ["escalation", "summary", "validation_error"];
const MANAGER_SUBJECT = /ESCALATION \[|Creator outreach summary|Upload rejected/i;

interface Mail { from: string; to: string[]; subject: string; text: string; message_id: string | null; in_reply_to: string | null; references: string[] }

async function creatorEmailOf(invId: string) {
  const { data: inv } = await db.from("invitations").select("batch_id, creator_id").eq("id", invId).single();
  if (!inv) return null;
  const { data: cr } = await db.from("batch_creators").select("email").eq("batch_id", inv.batch_id).eq("creator_id", inv.creator_id).single();
  return (cr?.email ?? "").toLowerCase() || null;
}

async function routeMail(m: Mail, source: string) {
  let invId: string | null = null, how = "";
  if (m.message_id) {
    const { data: seen } = await db.from("messages").select("id").eq("direction", "in").eq("rfc_message_id", m.message_id).maybeSingle();
    if (seen) return { ok: true, matched: true, duplicate: true };
  }

  // 1. Our Reply-To carries a per-invitation token: anything+TOKEN@
  const token = m.to.map((t) => t.match(/\+([a-f0-9]{8,})@/)?.[1]).find(Boolean);
  if (token) {
    const { data } = await db.from("invitations").select("id").eq("reply_token", token).maybeSingle();
    if (data) { invId = data.id; how = "token"; }
  }

  // 2. Thread headers point at one of our creator emails (never a manager email)
  if (!invId) {
    const ids = [m.in_reply_to, ...m.references].filter(Boolean).map((s) => s!.trim()).flatMap((s) => s.match(/<[^>]+>/g) ?? [s]);
    if (ids.length) {
      const { data } = await db.from("messages").select("invitation_id, kind, created_at").in("rfc_message_id", ids)
        .not("invitation_id", "is", null).order("created_at", { ascending: false });
      const hit = (data ?? []).find((r) => !MANAGER_KINDS.includes(r.kind));
      if (hit && !(data ?? []).some((r) => MANAGER_KINDS.includes(r.kind) && r.created_at > hit.created_at)) { invId = hit.invitation_id; how = "thread"; }
    }
  }

  // 3. [INV-xxx] in the subject + the creator's mailbox (open invitation first, newest first)
  if (!invId && !MANAGER_SUBJECT.test(m.subject)) {
    const tag = m.subject.match(/\[\s*(INV-[A-Za-z0-9_-]+)\s*\]/i)?.[1]?.toUpperCase();
    if (tag) {
      const { data } = await db.from("invitations").select("id, batch_id, creator_id, state, created_at").ilike("invite_id", tag).order("created_at", { ascending: false }).limit(50);
      const mine = [];
      for (const c of data ?? []) {
        const { data: cr } = await db.from("batch_creators").select("email").eq("batch_id", c.batch_id).eq("creator_id", c.creator_id).single();
        if (cr?.email && base(cr.email) === base(m.from)) mine.push(c);
      }
      const open = mine.find((c) => !["confirmed", "declined", "no_response", "escalated"].includes(c.state));
      const pick = open ?? mine[0];
      if (pick) { invId = pick.id; how = "subject"; }
    }
  }

  if (!invId) { await event(null, null, "unmatched_inbound", { from: m.from, subject: m.subject }); return { ok: true, matched: false }; }

  // Only the invited creator's mailbox can move a deal matched by subject or thread; the private token is proof enough.
  const crEmail = await creatorEmailOf(invId);
  if (how !== "token" && (!crEmail || base(crEmail) !== base(m.from))) {
    await event(null, invId, "foreign_sender", { from: m.from, subject: m.subject });
    return { ok: true, matched: false, reason: "sender is not the creator" };
  }
  const dec = await handleReply(invId, m.from, m.subject, m.text, source, m.message_id, m.in_reply_to);
  return { ok: true, matched: true, via: how, decision: dec };
}

// Outbox for the Vercel mail worker: claim queued mail, then acknowledge what was sent.
async function outbox(req: Request): Promise<Response> {
  if (!(await isInternal(req))) return json({ error: "Forbidden" }, 403);
  const body = await req.json().catch(() => ({}));
  if (body.op === "ack") { await ackOutbox(body.results ?? []); return json({ ok: true }); }
  return json({ ok: true, messages: await claimOutbox() });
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
    if (route === "outbox") return await outbox(req);
    return json({ error: "Not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
