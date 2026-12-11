import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";
import { decide, timer, TERMINAL, type Decision, type Extraction, type State } from "./engine.ts";
import { creatorEmail, escalationEmail, summaryEmail, type Ctx } from "./templates.ts";
import { extractFacts } from "./extract.ts";

export const db: SupabaseClient = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
export const APP_URL = Deno.env.get("APP_URL") ?? "https://glowleaf-creator-desk-two.vercel.app";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

export async function settings() {
  const { data, error } = await db.from("settings").select("*").eq("id", 1).single();
  if (error) throw error;
  return data as {
    reminder_after_min: number; no_response_after_min: number; email_mode: "log" | "resend" | "gmail";
    from_address: string; demo_redirect_to: string | null; inbound_domain: string | null;
  };
}

export async function event(batch_id: string | null, invitation_id: string | null, type: string, detail: Record<string, unknown> = {}) {
  await db.from("events").insert({ batch_id, invitation_id, type, detail });
}

export async function isSuppressed(email: string) {
  const { data } = await db.from("suppressions").select("email").eq("email", email.toLowerCase()).maybeSingle();
  return !!data;
}

// ---- Sending ----------------------------------------------------------------
interface SendArgs {
  batch_id: string; invitation_id?: string | null; kind: string; to: string; subject: string; body: string;
  toCreator: boolean; replyToken?: string;
}

/** Records the message first (unique indexes stop duplicates), then delivers. */
export async function send(a: SendArgs): Promise<"sent" | "queued" | "logged" | "duplicate" | "suppressed" | "failed"> {
  if (a.toCreator && await isSuppressed(a.to)) {
    await db.from("messages").insert({
      batch_id: a.batch_id, invitation_id: a.invitation_id, direction: "out", kind: `${a.kind}_blocked`,
      to_email: a.to, subject: a.subject, body: a.body, delivery: "suppressed",
    });
    return "suppressed";
  }
  const s = await settings();
  const id = crypto.randomUUID();
  const { data: row, error } = await db.from("messages").insert({
    id, batch_id: a.batch_id, invitation_id: a.invitation_id ?? null, direction: "out", kind: a.kind,
    to_email: a.to, from_email: s.from_address, subject: a.subject, body: a.body,
    delivery: s.email_mode === "gmail" ? "queued" : "pending", rfc_message_id: `<${id}@glowleaf.desk>`,
  }).select("id").single();
  if (error) {
    if ((error as { code?: string }).code === "23505") return "duplicate";
    throw error;
  }

  if (s.email_mode === "gmail") { kickMailWorker(); return "queued"; }
  if (s.email_mode === "log") {
    await db.from("messages").update({ delivery: "logged" }).eq("id", row.id);
    return "logged";
  }

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) {
    await db.from("messages").update({ delivery: "failed", error: "RESEND_API_KEY not set" }).eq("id", row.id);
    return "failed";
  }
  const realTo = s.demo_redirect_to || a.to;
  const body = s.demo_redirect_to ? `[Demo mode: this email was meant for ${a.to}]\n\n${a.body}` : a.body;
  const reply_to = a.replyToken && s.inbound_domain ? `reply+${a.replyToken}@${s.inbound_domain}` : undefined;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "content-type": "application/json", "Idempotency-Key": row.id },
      body: JSON.stringify({ from: s.from_address, to: [realTo], subject: a.subject, text: body, reply_to }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Resend ${res.status}: ${JSON.stringify(out)}`);
    await db.from("messages").update({ delivery: "sent", provider_id: out.id ?? null }).eq("id", row.id);
    return "sent";
  } catch (e) {
    await db.from("messages").update({ delivery: "failed", error: String(e) }).eq("id", row.id);
    return "failed";
  }
}

// Wake the Vercel mail worker so queued mail goes out within seconds (cron also runs it every minute).
let kicked = false;
export function kickMailWorker() {
  if (kicked) return;
  kicked = true;
  const p = (async () => {
    try {
      await new Promise((r) => setTimeout(r, 400)); // let the rest of this request queue its mail too
      const { data: secret } = await db.rpc("get_cron_secret");
      await fetch(`${APP_URL}/api/mail/run?send_only=1`, {
        method: "POST", headers: { "x-desk-secret": String(secret ?? ""), "content-type": "application/json" }, body: "{}",
        signal: AbortSignal.timeout(25000),
      });
    } catch (e) { console.error("kick failed", e); } finally { kicked = false; }
  })();
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
}

// ---- Outbox (used by the Vercel mail worker) ---------------------------------
const MANAGER_KINDS = ["escalation", "summary", "validation_error"];

export async function claimOutbox() {
  const { data: rows, error } = await db.rpc("claim_outbox", { n: 20 });
  if (error) throw error;
  const out = [];
  for (const m of rows ?? []) {
    let reply_token: string | null = null, in_reply_to: string | null = null, references: string[] = [];
    if (m.invitation_id && !MANAGER_KINDS.includes(m.kind)) {
      const { data: inv } = await db.from("invitations").select("reply_token").eq("id", m.invitation_id).single();
      reply_token = inv?.reply_token ?? null;
      const { data: thread } = await db.from("messages").select("rfc_message_id, direction, kind, created_at")
        .eq("invitation_id", m.invitation_id).lt("created_at", m.created_at).not("rfc_message_id", "is", null)
        .order("created_at", { ascending: true });
      const t = (thread ?? []).filter((r) => !MANAGER_KINDS.includes(r.kind));
      references = t.map((r) => r.rfc_message_id!).slice(-10);
      in_reply_to = references.at(-1) ?? null;
    }
    out.push({ id: m.id, kind: m.kind, to: m.to_email, subject: m.subject, body: m.body, message_id: m.rfc_message_id ?? `<${m.id}@glowleaf.desk>`, reply_token, in_reply_to, references, attempts: m.attempts });
  }
  return out;
}

export async function ackOutbox(results: { id: string; ok: boolean; error?: string; attempts?: number }[]) {
  for (const r of results) {
    if (r.ok) await db.from("messages").update({ delivery: "sent", error: null }).eq("id", r.id);
    else await db.from("messages").update({ delivery: (r.attempts ?? 0) >= 6 ? "failed" : "queued", error: String(r.error ?? "send failed").slice(0, 500) }).eq("id", r.id);
  }
}

// ---- Loading ----------------------------------------------------------------
export async function loadInvitation(id: string) {
  const { data: inv, error } = await db.from("invitations").select("*").eq("id", id).single();
  if (error) throw error;
  const { data: cr, error: e2 } = await db.from("batch_creators").select("*")
    .eq("batch_id", inv.batch_id).eq("creator_id", inv.creator_id).single();
  if (e2) throw e2;
  return { inv, cr };
}

export function ctxOf(inv: Record<string, any>, cr: Record<string, any>, offered: number | null = inv.offered_fee): Ctx {
  return {
    invite_id: inv.invite_id, campaign: inv.campaign, deliverables: inv.deliverables, post_deadline: inv.post_deadline,
    creator_name: cr.name, creator_email: cr.email, offered_fee: offered, manager_email: inv.manager_email,
  };
}

// ---- Starting a batch --------------------------------------------------------
export async function startBatch(batch_id: string) {
  const { data: invs } = await db.from("invitations").select("id").eq("batch_id", batch_id).eq("state", "queued");
  for (const { id } of invs ?? []) {
    const { inv, cr } = await loadInvitation(id);
    if (await isSuppressed(cr.email)) {
      await close(inv, "declined", "DECLINED", "Creator previously asked not to be emailed; not contacted");
      continue;
    }
    if (inv.state !== "queued") continue;
    const c = ctxOf(inv, cr, cr.standard_fee);
    const m = creatorEmail("invite", c);
    const r = await send({ batch_id, invitation_id: id, kind: "invite", to: cr.email, ...m, toCreator: true, replyToken: inv.reply_token });
    await db.from("invitations").update({
      state: "awaiting_reply", offered_fee: cr.standard_fee, waiting_since: new Date().toISOString(),
    }).eq("id", id).eq("state", "queued");
    await event(batch_id, id, "invited", { fee: cr.standard_fee, delivery: r });
  }
  await maybeFinish(batch_id);
}

async function close(inv: Record<string, any>, state: State, outcome: string, reason: string, extra: Record<string, unknown> = {}) {
  await db.from("invitations").update({
    state, outcome, outcome_reason: reason, closed_at: new Date().toISOString(), ...extra,
  }).eq("id", inv.id);
  await event(inv.batch_id, inv.id, "closed", { outcome, reason });
}

// ---- Handling a reply --------------------------------------------------------
export async function handleReply(invitation_id: string, from: string, subject: string, text: string, source: string, rfcId: string | null = null, inReplyTo: string | null = null) {
  if (rfcId) {
    const { data: seen } = await db.from("messages").select("id").eq("direction", "in").eq("rfc_message_id", rfcId).maybeSingle();
    if (seen) return { duplicate: true } as unknown as Decision;
  }
  let { inv, cr } = await loadInvitation(invitation_id);

  const { data: lastOut } = await db.from("messages").select("body").eq("invitation_id", inv.id)
    .eq("direction", "out").order("created_at", { ascending: false }).limit(1).maybeSingle();

  const { x, source: how } = await extractFacts(text, {
    creatorName: cr.name, campaign: inv.campaign, deliverables: inv.deliverables, deadline: inv.post_deadline,
    offeredFee: inv.offered_fee, lastOutbound: lastOut?.body ?? "",
  });

  const { data: msg, error: insErr } = await db.from("messages").insert({
    batch_id: inv.batch_id, invitation_id: inv.id, direction: "in", kind: "reply", from_email: from,
    to_email: "partnerships", subject, body: text, extraction: { ...x, parsed_by: how, via: source }, delivery: "received",
    rfc_message_id: rfcId, in_reply_to: inReplyTo,
  }).select("id").single();
  if (insErr) {
    if ((insErr as { code?: string }).code === "23505") return { duplicate: true } as unknown as Decision;
    throw insErr;
  }

  // Optimistic concurrency: retry if another reply changed the invitation meanwhile.
  for (let attempt = 0; attempt < 3; attempt++) {
    const d = decide(
      { state: inv.state, offered_fee: inv.offered_fee, counter_used: inv.counter_used, clarify_used: inv.clarify_used },
      { standard: cr.standard_fee, max: cr.max_fee }, x,
    );
    await db.from("messages").update({ decision: d }).eq("id", msg!.id);
    if (d.ignore) { await event(inv.batch_id, inv.id, "late_reply", { summary: x.summary }); return d; }

    const patch: Record<string, unknown> = {
      state: d.next, ever_replied: true, waiting_since: new Date().toISOString(),
    };
    if (d.offered_fee !== undefined) patch.offered_fee = d.offered_fee;
    if (d.asked_fee !== undefined) patch.last_asked_fee = d.asked_fee;
    if (d.set_counter_used) patch.counter_used = true;
    if (d.set_clarify_used) patch.clarify_used = true;
    if (d.outcome) {
      patch.outcome = d.outcome; patch.outcome_reason = d.reason; patch.closed_at = new Date().toISOString();
      if (d.agreed_fee !== undefined) patch.agreed_fee = d.agreed_fee;
      if (d.outcome === "ESCALATED") patch.escalation_reason = d.reason;
    }
    const { data: upd, error } = await db.from("invitations").update(patch)
      .eq("id", inv.id).eq("state", inv.state).select("id");
    if (error) throw error;
    if (!upd?.length) { ({ inv, cr } = await loadInvitation(invitation_id)); continue; }

    if (d.suppress) await db.from("suppressions").upsert({ email: cr.email.toLowerCase(), reason: `Asked during ${inv.invite_id}` });
    await event(inv.batch_id, inv.id, "decision", { ...d, summary: x.summary });
    await deliverDecisionEmails(inv, cr, d, x, text);
    await maybeFinish(inv.batch_id);
    return d;
  }
  throw new Error("Could not apply reply after 3 attempts");
}

async function deliverDecisionEmails(inv: Record<string, any>, cr: Record<string, any>, d: Decision, x: Extraction, text: string) {
  const offered = d.agreed_fee ?? d.offered_fee ?? inv.offered_fee;
  const c = ctxOf(inv, cr, offered);
  for (const kind of d.emails) {
    if (kind === "escalation") {
      const m = escalationEmail(ctxOf(inv, cr), d.reason, text, x.fee, cr.standard_fee, cr.max_fee, APP_URL);
      await send({ batch_id: inv.batch_id, invitation_id: inv.id, kind, to: inv.manager_email, ...m, toCreator: false });
    } else {
      const m = creatorEmail(kind, c);
      await send({ batch_id: inv.batch_id, invitation_id: inv.id, kind, to: cr.email, ...m, toCreator: true, replyToken: inv.reply_token });
    }
  }
}

// ---- Timers -----------------------------------------------------------------
export async function runTimers() {
  const s = await settings();
  // Resume: any invitation still queued in a running batch gets its invite (idempotent via unique index)
  const { data: queued } = await db.from("invitations").select("batch_id").eq("state", "queued");
  for (const b of new Set((queued ?? []).map((q) => q.batch_id))) {
    const { data: bs } = await db.from("batches").select("status").eq("id", b).single();
    if (bs?.status === "running") await startBatch(b);
  }
  const { data: open } = await db.from("invitations").select("id, batch_id, state, reminder_sent, ever_replied, waiting_since")
    .not("state", "in", `(${TERMINAL.join(",")},queued)`);
  const now = new Date();
  let reminded = 0, closed = 0;
  for (const row of open ?? []) {
    const { inv, cr } = await loadInvitation(row.id);
    const act = timer({ ...row, state: row.state as State, suppressed: await isSuppressed(cr.email) }, now, s.reminder_after_min, s.no_response_after_min);
    if (act.type === "remind") {
      const { data: upd } = await db.from("invitations").update({ reminder_sent: true, state: row.state === "awaiting_reply" ? "reminded" : row.state, waiting_since: now.toISOString() })
        .eq("id", row.id).eq("reminder_sent", false).select("id");
      if (!upd?.length) continue;
      const m = creatorEmail("reminder", ctxOf(inv, cr));
      await send({ batch_id: inv.batch_id, invitation_id: inv.id, kind: "reminder", to: cr.email, ...m, toCreator: true, replyToken: inv.reply_token });
      await event(inv.batch_id, inv.id, "reminded");
      reminded++;
    } else if (act.type === "close") {
      const { data: upd } = await db.from("invitations").update({
        state: "no_response", outcome: "NO_RESPONSE", outcome_reason: act.reason, closed_at: now.toISOString(),
      }).eq("id", row.id).eq("state", row.state).select("id");
      if (upd?.length) { await event(inv.batch_id, inv.id, "closed", { outcome: "NO_RESPONSE", reason: act.reason }); closed++; }
    }
  }
  const { data: running } = await db.from("batches").select("id").eq("status", "running");
  for (const b of running ?? []) await maybeFinish(b.id);
  return { checked: open?.length ?? 0, reminded, closed };
}

// ---- Summary ----------------------------------------------------------------
export async function maybeFinish(batch_id: string) {
  const { data: b } = await db.from("batches").select("status").eq("id", batch_id).single();
  if (b?.status !== "running") return false;
  const { data: invs } = await db.from("invitations").select("invite_id, state, outcome, agreed_fee, manager_email").eq("batch_id", batch_id);
  if (!invs?.length || invs.some((i) => !TERMINAL.includes(i.state as State))) return false;
  const byManager = new Map<string, typeof invs>();
  for (const i of invs) byManager.set(i.manager_email, [...(byManager.get(i.manager_email) ?? []), i]);
  for (const [mgr, rows] of byManager) {
    const m = summaryEmail(rows.map((r) => ({ invite_id: r.invite_id, outcome: r.outcome!, agreed_fee: r.agreed_fee })));
    await send({ batch_id, kind: "summary", to: mgr, ...m, toCreator: false });
  }
  await db.from("batches").update({ status: "complete", completed_at: new Date().toISOString(), summary_sent_at: new Date().toISOString() })
    .eq("id", batch_id).eq("status", "running");
  await event(batch_id, null, "summary_sent", { managers: [...byManager.keys()] });
  return true;
}

export async function requireUser(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  return data.user ?? null;
}

export async function isInternal(req: Request) {
  const s = req.headers.get("x-cron-secret");
  if (!s) return false;
  const { data } = await db.rpc("check_cron_secret", { s });
  return data === true;
}
