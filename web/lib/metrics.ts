import type { Creator, Invitation, Message } from "./types";
import { statusOf } from "./format";

export function campaignMetrics(invs: Invitation[], crOf: Map<string, Creator>, msgs: Message[]) {
  const total = invs.length;
  const by = (o: string) => invs.filter((i) => statusOf(i) === o);
  const confirmed = by("CONFIRMED");
  const spend = confirmed.reduce((s, i) => s + (i.agreed_fee ?? 0), 0);
  const stdOfConfirmed = confirmed.reduce((s, i) => s + (crOf.get(i.creator_id)?.standard_fee ?? 0), 0);
  const maxOfConfirmed = confirmed.reduce((s, i) => s + (crOf.get(i.creator_id)?.max_fee ?? 0), 0);
  const approvedAll = invs.reduce((s, i) => s + (crOf.get(i.creator_id)?.max_fee ?? 0), 0);
  const replied = invs.filter((i) => i.ever_replied).length;
  const negotiated = invs.filter((i) => i.last_asked_fee != null || i.counter_used || i.state === "awaiting_confirm").length;
  const overMax = confirmed.filter((i) => (i.agreed_fee ?? 0) > (crOf.get(i.creator_id)?.max_fee ?? Infinity)).length;
  // time from invite to first reply
  const firstOut = new Map<string, number>(), firstIn = new Map<string, number>();
  for (const m of msgs) {
    if (!m.invitation_id) continue;
    const t = new Date(m.created_at).getTime();
    if (m.direction === "out" && m.kind === "invite" && !firstOut.has(m.invitation_id)) firstOut.set(m.invitation_id, t);
    if (m.direction === "in" && !firstIn.has(m.invitation_id)) firstIn.set(m.invitation_id, t);
  }
  const waits = [...firstIn].map(([id, t]) => (firstOut.has(id) ? (t - firstOut.get(id)!) / 60000 : null)).filter((x): x is number => x != null && x >= 0);
  const avgReplyMin = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null;
  const emailsOut = msgs.filter((m) => m.direction === "out").length;
  return {
    total, confirmed, escalated: by("ESCALATED"), live: by("LIVE"), declined: by("DECLINED"), noResp: by("NO_RESPONSE"),
    done: invs.filter((i) => i.outcome).length, spend, stdOfConfirmed, maxOfConfirmed, approvedAll, replied, negotiated, overMax,
    avgReplyMin, emailsOut,
  };
}

export function toCsv(invs: Invitation[], crOf: Map<string, Creator>) {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["invite_id", "status", "agreed_fee", "creator_id", "name", "email", "niche", "standard_fee", "max_fee", "offered_fee", "asked_fee", "reason"];
  const rows = invs.map((i) => { const c = crOf.get(i.creator_id); return [i.invite_id, i.outcome ?? "IN_PROGRESS", i.agreed_fee ?? "", i.creator_id, c?.name, c?.email, c?.niche, c?.standard_fee, c?.max_fee, i.offered_fee, i.last_asked_fee ?? "", i.outcome_reason ?? ""].map(esc).join(","); });
  return [head.join(","), ...rows].join("\n");
}

export const summaryLines = (invs: Invitation[]) =>
  [...invs].sort((a, b) => a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true }))
    .map((i) => `${i.invite_id} | ${i.outcome ?? "IN_PROGRESS"} | ${i.outcome === "CONFIRMED" && i.agreed_fee != null ? i.agreed_fee : "-"}`).join("\n");
