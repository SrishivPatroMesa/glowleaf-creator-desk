// Mail worker: sends queued email through Gmail (SMTP) and reads creator replies from the inbox (IMAP).
// Called every minute by Supabase pg_cron, and right after new mail is queued. Auth: x-desk-secret header.
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { SUPABASE_URL } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const USER = (process.env.GMAIL_USER ?? "").trim();
const PASS = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");
const SECRET = process.env.DESK_SECRET ?? "";
const FROM_NAME = process.env.MAIL_FROM_NAME ?? "Glowleaf Partnerships";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

async function desk(route: string, body: unknown) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/desk/${route}`, {
    method: "POST", cache: "no-store",
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "content-type": "application/json", "x-cron-secret": SECRET },
    body: JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({}));
  return { status: r.status, out };
}

const plusAddress = (token: string) => { const [u, d] = USER.split("@"); return `${u}+${token}@${d}`; };

async function sendQueued() {
  const { status, out } = await desk("outbox", { op: "claim" });
  if (status !== 200) return { error: `claim ${status}: ${JSON.stringify(out)}` };
  const msgs: any[] = out.messages ?? [];
  if (!msgs.length) return { sent: 0, failed: 0 };
  const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: USER, pass: PASS } });
  const results: { id: string; ok: boolean; error?: string; attempts: number }[] = [];
  for (const m of msgs) {
    try {
      await tx.sendMail({
        from: { name: FROM_NAME, address: USER }, to: m.to, subject: m.subject, text: m.body,
        messageId: m.message_id,
        ...(m.reply_token ? { replyTo: { name: FROM_NAME, address: plusAddress(m.reply_token) } } : {}),
        ...(m.in_reply_to ? { inReplyTo: m.in_reply_to, references: m.references } : {}),
        headers: { "X-Glowleaf-Kind": m.kind },
      });
      results.push({ id: m.id, ok: true, attempts: m.attempts });
    } catch (e) {
      results.push({ id: m.id, ok: false, error: String((e as Error)?.message ?? e), attempts: m.attempts });
    }
  }
  tx.close();
  await desk("outbox", { op: "ack", results });
  return { sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, errors: results.filter((r) => !r.ok).map((r) => r.error) };
}

const isAuto = (p: any, from: string) => {
  const h = p.headers as Map<string, any>;
  const auto = String(h.get("auto-submitted") ?? "no").toLowerCase();
  return /mailer-daemon|postmaster|no-?reply/i.test(from) || (auto !== "no" && auto !== "") ||
    h.has("x-autoreply") || h.has("x-autorespond") || String(h.get("precedence") ?? "").match(/bulk|junk|list/i) ||
    /^(automatic reply|auto(-| )?reply|out of (the )?office|delivery status notification|undeliverable|mail delivery)/i.test(p.subject ?? "");
};

const DONE = "glowleaf-done";
async function markDone(client: ImapFlow, uid: number) {
  await client.messageFlagsAdd(String(uid), [DONE], { uid: true, useLabels: true });
  await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
}

// Diagnostics: subjects/senders/labels of the newest messages in the inbox (no bodies).
async function peek() {
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: USER, pass: PASS }, logger: false });
  await client.connect();
  const out: unknown[] = [];
  for (const box of ["[Gmail]/All Mail", "[Gmail]/Spam"]) {
    const lock = await client.getMailboxLock(box);
    try {
      const uids = (await client.search({ gmraw: "newer_than:1d INV" }, { uid: true })) || [];
      if (uids.length) for await (const m of client.fetch(uids.slice(-15).join(","), { envelope: true, flags: true, labels: true }, { uid: true }))
        out.push({ box, uid: m.uid, subject: m.envelope?.subject, from: m.envelope?.from?.[0]?.address, to: m.envelope?.to?.map((a) => a.address), flags: [...(m.flags ?? [])], labels: [...(m.labels ?? [])] });
    } finally { lock.release(); }
  }
  await client.logout();
  return out;
}

// Creator replies are read from the inbox AND from spam (short replies like "Yes" often land in spam);
// a Glowleaf reply found in spam is processed and moved back to the inbox.
async function readInbox() {
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: USER, pass: PASS }, logger: false });
  await client.connect();
  const stats = { seen: 0, matched: 0, unmatched: 0, skipped: 0, rescued_from_spam: 0, errors: [] as string[] };
  for (const box of ["INBOX", "[Gmail]/Spam"]) {
    try { await readBox(client, box, stats); } catch (e) { stats.errors.push(`${box}: ${String((e as Error).message ?? e)}`); }
  }
  await client.logout();
  return stats;
}

async function readBox(client: ImapFlow, box: string, stats: { seen: number; matched: number; unmatched: number; skipped: number; rescued_from_spam: number; errors: string[] }) {
  const spam = box !== "INBOX";
  const lock = await client.getMailboxLock(box);
  try {
    // Read or unread doesn't matter (someone may open the inbox): anything from the last 2 days that we
    // haven't labelled glowleaf-done yet. Duplicates are also blocked in the database by Message-ID.
    const unseen = (await client.search({ gmraw: `newer_than:2d -label:${DONE}` }, { uid: true })) || [];
    // Only touch Glowleaf mail: [INV-xxx] in the subject, our +token reply address, or a reply to one of our emails.
    // Everything else in the inbox is left exactly as it is (stays unread, never read by the app).
    const [u, d] = USER.toLowerCase().split("@");
    const uids: number[] = [];
    if (unseen.length) {
      for await (const m of client.fetch(unseen.join(","), { envelope: true, headers: ["in-reply-to", "references", "delivered-to"] }, { uid: true })) {
        const subj = m.envelope?.subject ?? "";
        const to = [...(m.envelope?.to ?? []), ...(m.envelope?.cc ?? [])].map((a) => (a.address ?? "").toLowerCase());
        const hdr = m.headers ? m.headers.toString().toLowerCase() : "";
        const isOurs = /\[\s*inv-[a-z0-9_-]+\s*\]/i.test(subj) || to.some((a) => a.startsWith(`${u}+`) && a.endsWith(`@${d}`)) ||
          hdr.includes("@glowleaf.desk") || hdr.includes(`${u}+`);
        if (isOurs) uids.push(m.uid);
      }
    }
    for (const uid of uids.slice(0, 25)) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const p: any = await simpleParser(msg.source);
      const from = (p.from?.value?.[0]?.address ?? "").toLowerCase();
      stats.seen++;
      if (!from || from === USER.toLowerCase() || isAuto(p, from)) {
        stats.skipped++; if (!spam) await markDone(client, uid); continue;
      }
      const addrs = (x: any) => (Array.isArray(x) ? x : x ? [x] : []).flatMap((a: any) => a.value ?? []).map((v: any) => v.address).filter(Boolean);
      const deliveredTo = [].concat(p.headers.get("delivered-to") ?? []).map(String);
      const text = (p.text && p.text.trim()) ? p.text : String(p.html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
      const refs = Array.isArray(p.references) ? p.references : p.references ? String(p.references).split(/\s+/) : [];
      const { status, out } = await desk("inbound", { mail: {
        from, to: [...addrs(p.to), ...addrs(p.cc), ...deliveredTo], subject: p.subject ?? "", text,
        message_id: p.messageId ?? `<imap-${uid}@${USER}>`, in_reply_to: p.inReplyTo ?? null, references: refs,
      } });
      if (status >= 500 || status === 0) { stats.errors.push(`uid ${uid}: ${status} ${JSON.stringify(out).slice(0, 200)}`); continue; } // retry next minute
      await markDone(client, uid);
      if (spam) { await client.messageMove(String(uid), "INBOX", { uid: true }); stats.rescued_from_spam++; }
      if (out.matched) stats.matched++; else stats.unmatched++;
    }
  } finally { lock.release(); }
}

export async function POST(req: Request) {
  if (!SECRET || req.headers.get("x-desk-secret") !== SECRET) return json({ error: "Forbidden" }, 403);
  if (!USER || !PASS) return json({ ok: false, error: "GMAIL_USER / GMAIL_APP_PASSWORD not set in Vercel" }, 503);
  const sendOnly = new URL(req.url).searchParams.get("send_only") === "1";
  if (new URL(req.url).searchParams.get("peek") === "1") return json(await peek());
  const out: Record<string, unknown> = {};
  try { out.send = await sendQueued(); } catch (e) { out.send = { error: String((e as Error).message ?? e) }; }
  if (!sendOnly) {
    try { out.inbox = await readInbox(); } catch (e) { out.inbox = { error: String((e as Error).message ?? e) }; }
    // A reply may have produced new mail (confirm, counter...): send it now rather than next minute.
    try { out.send2 = await sendQueued(); } catch (e) { out.send2 = { error: String((e as Error).message ?? e) }; }
  }
  return json({ ok: true, ...out });
}

export async function GET() {
  return json({ ok: true, mailbox: USER ? USER.replace(/^(.).*(@.*)$/, "$1***$2") : null, configured: !!(USER && PASS && SECRET) });
}
