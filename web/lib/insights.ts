// Pure analytics over campaigns, invitations and creators. Everything the Reports and Find creators pages show comes from here.
import type { Batch, Creator, Invitation, Message } from "./types";

export type Period = "30d" | "quarter" | "lastq" | "year" | "all";
export const PERIODS: { k: Period; label: string; hint: string }[] = [
  { k: "30d", label: "Last 30 days", hint: "Campaigns uploaded in the last 30 days" },
  { k: "quarter", label: "This quarter", hint: "Since the start of this quarter" },
  { k: "lastq", label: "Last quarter", hint: "The previous calendar quarter" },
  { k: "year", label: "This financial year", hint: "Since 1 April" },
  { k: "all", label: "All time", hint: "Everything since you started" },
];
export function inPeriod(iso: string, p: Period, now = new Date()) {
  const t = new Date(iso);
  const qStart = (d: Date) => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
  switch (p) {
    case "30d": return now.getTime() - t.getTime() <= 30 * 86400000;
    case "quarter": return t >= qStart(now);
    case "lastq": { const s = qStart(now); const ls = new Date(s.getFullYear(), s.getMonth() - 3, 1); return t >= ls && t < s; }
    case "year": { const fy = new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1); return t >= fy; }
    default: return true;
  }
}

export const sizeOf = (f?: number | null) => f == null ? "Unknown" : f < 10000 ? "Nano" : f < 100000 ? "Micro" : f < 500000 ? "Mid" : "Macro";
export const SIZE_ORDER = ["Nano", "Micro", "Mid", "Macro", "Unknown"];
export const feeBand = (std: number) => std < 7500 ? "Under ₹7.5k" : std < 12500 ? "₹7.5k to ₹12.5k" : "₹12.5k and up";
export const compact = (n?: number | null) => n == null ? "–" : n >= 100000 ? `${(n / 100000).toFixed(n >= 1000000 ? 0 : 1).replace(/\.0$/, "")}L` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}K` : String(n);

export interface Data { batches: Batch[]; creators: Creator[]; invs: Invitation[]; msgs: Pick<Message, "invitation_id" | "direction" | "kind" | "created_at">[]; suppressed: Set<string> }

/** first-reply minutes per invitation */
export function replyTimes(msgs: Data["msgs"]) {
  const out = new Map<string, number>(), inn = new Map<string, number>();
  for (const m of msgs) {
    if (!m.invitation_id) continue; const t = new Date(m.created_at).getTime();
    if (m.direction === "out" && m.kind === "invite" && !out.has(m.invitation_id)) out.set(m.invitation_id, t);
    if (m.direction === "in" && !inn.has(m.invitation_id)) inn.set(m.invitation_id, t);
  }
  const r = new Map<string, number>();
  for (const [id, t] of inn) if (out.has(id) && t >= out.get(id)!) r.set(id, (t - out.get(id)!) / 60000);
  return r;
}

export interface Row { inv: Invitation; cr: Creator; batch: Batch; replyMin: number | null }
export function joinRows(d: Data, p: Period): Row[] {
  const bOf = new Map(d.batches.map((b) => [b.id, b]));
  const cOf = new Map(d.creators.map((c) => [`${c.batch_id}|${c.creator_id}`, c]));
  const rt = replyTimes(d.msgs);
  return d.invs.flatMap((inv) => {
    const batch = bOf.get(inv.batch_id); const cr = cOf.get(`${inv.batch_id}|${inv.creator_id}`);
    if (!batch || !cr || batch.status === "rejected" || !inPeriod(batch.created_at, p)) return [];
    return [{ inv, cr, batch, replyMin: rt.get(inv.id) ?? null }];
  });
}

export interface Agg {
  invites: number; creators: number; deals: number; spend: number; stdOfDeals: number; maxOfDeals: number; approved: number;
  replied: number; replyMins: number[]; escalated: number; declined: number; noResp: number; live: number; overMax: number;
}
export function aggregate(rows: Row[]): Agg & { conversion: number; premium: number | null; replyRate: number; avgReply: number | null; headroom: number } {
  const a: Agg = { invites: 0, creators: 0, deals: 0, spend: 0, stdOfDeals: 0, maxOfDeals: 0, approved: 0, replied: 0, replyMins: [], escalated: 0, declined: 0, noResp: 0, live: 0, overMax: 0 };
  const people = new Set<string>();
  for (const { inv, cr, replyMin } of rows) {
    a.invites++; people.add(cr.email.toLowerCase()); a.approved += cr.max_fee;
    if (inv.ever_replied) a.replied++;
    if (replyMin != null) a.replyMins.push(replyMin);
    if (inv.outcome === "CONFIRMED") { a.deals++; a.spend += inv.agreed_fee ?? 0; a.stdOfDeals += cr.standard_fee; a.maxOfDeals += cr.max_fee; if ((inv.agreed_fee ?? 0) > cr.max_fee) a.overMax++; }
    else if (inv.outcome === "ESCALATED") a.escalated++;
    else if (inv.outcome === "DECLINED") a.declined++;
    else if (inv.outcome === "NO_RESPONSE") a.noResp++;
    else a.live++;
  }
  a.creators = people.size;
  return {
    ...a,
    conversion: a.invites ? a.deals / a.invites : 0,
    premium: a.stdOfDeals ? (a.spend - a.stdOfDeals) / a.stdOfDeals : null,
    replyRate: a.invites ? a.replied / a.invites : 0,
    avgReply: a.replyMins.length ? a.replyMins.reduce((x, y) => x + y, 0) / a.replyMins.length : null,
    headroom: a.maxOfDeals - a.spend,
  };
}

export type Next = "Rebook" | "Keep" | "Renegotiate" | "Review terms" | "Try later" | "Don't contact";
export const NEXT_HINT: Record<Next, string> = {
  Rebook: "Closed at standard fee", Keep: "Closed above standard, within max", Renegotiate: "Asked above your approved max",
  "Review terms": "Asked for terms outside the brief", "Try later": "Didn't reply", "Don't contact": "Asked not to be emailed",
};
export interface CreatorAgg {
  key: string; name: string; email: string; handle: string | null; niche: string; city: string | null; size: string;
  followers: number | null; er: number | null; views: number | null; standard: number; max: number;
  invites: number; deals: number; spend: number; avgFee: number | null; premium: number | null; replyRate: number; avgReply: number | null;
  last: string; lastAsked: number | null; optedOut: boolean; next: Next; sample: boolean; campaigns: string[];
}
export function byCreator(rows: Row[], suppressed: Set<string>): CreatorAgg[] {
  const g = new Map<string, Row[]>();
  for (const r of rows) { const k = r.cr.email.toLowerCase(); g.set(k, [...(g.get(k) ?? []), r]); }
  return [...g.entries()].map(([key, rs]) => {
    rs.sort((a, b) => a.batch.created_at.localeCompare(b.batch.created_at));
    const latest = rs[rs.length - 1]; const a = aggregate(rs);
    const lastAsked = [...rs].reverse().find((r) => r.inv.last_asked_fee != null)?.inv.last_asked_fee ?? null;
    const optedOut = suppressed.has(key);
    const confirmed = rs.filter((r) => r.inv.outcome === "CONFIRMED");
    let next: Next;
    if (optedOut) next = "Don't contact";
    else if (confirmed.length) next = confirmed.every((r) => (r.inv.agreed_fee ?? 0) <= r.cr.standard_fee) ? "Rebook" : "Keep";
    else if (rs.some((r) => r.inv.outcome === "ESCALATED")) next = "Review terms";
    else if (rs.some((r) => r.inv.outcome === "DECLINED" && (r.inv.last_asked_fee ?? 0) > r.cr.max_fee)) next = "Renegotiate";
    else next = "Try later";
    return {
      key, name: latest.cr.name, email: latest.cr.email, handle: latest.cr.instagram_handle ?? null, niche: latest.cr.niche, city: latest.cr.city ?? null,
      size: sizeOf(latest.cr.followers), followers: latest.cr.followers ?? null, er: latest.cr.engagement_rate != null ? Number(latest.cr.engagement_rate) : null,
      views: latest.cr.avg_views ?? null, standard: latest.cr.standard_fee, max: latest.cr.max_fee,
      invites: a.invites, deals: a.deals, spend: a.spend, avgFee: a.deals ? Math.round(a.spend / a.deals) : null, premium: a.premium,
      replyRate: a.replyRate, avgReply: a.avgReply, last: latest.inv.outcome ?? "LIVE", lastAsked, optedOut, next,
      sample: rs.every((r) => r.batch.is_sample), campaigns: [...new Set(rs.map((r) => r.inv.campaign))],
    };
  });
}

export function byCampaign(rows: Row[]) {
  const g = new Map<string, Row[]>();
  for (const r of rows) g.set(r.batch.id, [...(g.get(r.batch.id) ?? []), r]);
  return [...g.values()].map((rs) => {
    const b = rs[0].batch; const a = aggregate(rs);
    const closeMin = b.completed_at ? (new Date(b.completed_at).getTime() - new Date(b.created_at).getTime()) / 60000 : null;
    return { id: b.id, name: rs[0].inv.campaign, status: b.status, created: b.created_at, sample: !!b.is_sample, closeMin, ...a };
  }).sort((x, y) => y.created.localeCompare(x.created));
}

export type CohortKey = "size" | "niche" | "city" | "band";
export const COHORTS: { k: CohortKey; label: string }[] = [{ k: "size", label: "Creator size" }, { k: "niche", label: "Niche" }, { k: "city", label: "City" }, { k: "band", label: "Fee band" }];
export function byCohort(rows: Row[], k: CohortKey) {
  const keyOf = (r: Row) => k === "size" ? sizeOf(r.cr.followers) : k === "niche" ? r.cr.niche || "Unknown" : k === "city" ? r.cr.city || "Unknown" : feeBand(r.cr.standard_fee);
  const g = new Map<string, Row[]>();
  for (const r of rows) g.set(keyOf(r), [...(g.get(keyOf(r)) ?? []), r]);
  const out = [...g.entries()].map(([name, rs]) => ({ name, ...aggregate(rs) }));
  return k === "size" ? out.sort((a, b) => SIZE_ORDER.indexOf(a.name) - SIZE_ORDER.indexOf(b.name)) : out.sort((a, b) => b.invites - a.invites);
}
