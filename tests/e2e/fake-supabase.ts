// Minimal in-memory stand-in for the supabase-js query builder used by core.ts.
// Enforces the same unique indexes and fee-ceiling trigger as the real schema.
type Row = Record<string, any>;
export const tables: Record<string, Row[]> = {
  settings: [{ id: 1, reminder_after_min: 1, no_response_after_min: 1, email_mode: "log", from_address: "Glowleaf <x@resend.dev>", demo_redirect_to: null, inbound_domain: null }],
  batches: [], batch_creators: [], invitations: [], messages: [], suppressions: [], events: [],
};
let n = 0; const uid = () => `id-${++n}`;
const ONCE = ["invite","reminder","clarify","counter","escalation","holding","confirm","decline"];

function constraints(t: string, r: Row, rows: Row[]) {
  if (t === "messages" && r.direction === "out") {
    if (ONCE.includes(r.kind) && r.invitation_id && rows.some((x) => x !== r && x.direction === "out" && x.kind === r.kind && x.invitation_id === r.invitation_id)) return { code: "23505", message: "dup" };
    if (r.kind === "summary" && rows.some((x) => x !== r && x.kind === "summary" && x.batch_id === r.batch_id && x.to_email === r.to_email)) return { code: "23505", message: "dup summary" };
  }
  if (t === "invitations") {
    const cr = tables.batch_creators.find((c) => c.batch_id === r.batch_id && c.creator_id === r.creator_id);
    if (r.offered_fee != null && r.offered_fee > cr.max_fee) return { code: "P0001", message: `offered_fee ${r.offered_fee} > max` };
    if (r.agreed_fee != null && r.agreed_fee > cr.max_fee) return { code: "P0001", message: `agreed_fee ${r.agreed_fee} > max` };
    if ((r.outcome === "CONFIRMED") !== (r.agreed_fee != null) && r.outcome) return { code: "23514", message: "confirmed needs fee" };
  }
  if (t === "suppressions" && rows.filter((x) => x.email === r.email).length > 1) return { code: "23505", message: "dup" };
  return null;
}

class Q {
  filters: ((r: Row) => boolean)[] = []; op = "select"; payload: any; wantRows = false; mode: "many" | "single" | "maybe" = "many";
  orderBy?: [string, boolean]; lim?: number;
  constructor(public t: string) {}
  select(_c?: string) { if (this.op !== "select") this.wantRows = true; return this; }
  insert(p: any) { this.op = "insert"; this.payload = p; return this; }
  update(p: any) { this.op = "update"; this.payload = p; return this; }
  upsert(p: any) { this.op = "upsert"; this.payload = p; return this; }
  eq(k: string, v: any) { this.filters.push((r) => r[k] === v); return this; }
  not(k: string, _op: string, list: string) { const vals = list.replace(/[()]/g, "").split(","); this.filters.push((r) => !vals.includes(r[k])); return this; }
  order(k: string, o: { ascending: boolean }) { this.orderBy = [k, o.ascending]; return this; }
  limit(l: number) { this.lim = l; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  then(res: any, rej: any) { try { res(this.run()); } catch (e) { rej(e); } }
  run() {
    const rows = tables[this.t];
    let out: Row[] = [];
    if (this.op === "insert" || this.op === "upsert") {
      for (const p of [].concat(this.payload)) {
        if (this.op === "upsert") { const ex = rows.find((x) => x.email === (p as Row).email); if (ex) { Object.assign(ex, p); out.push(ex); continue; } }
        const r: Row = { id: uid(), created_at: new Date().toISOString(), state: this.t === "invitations" ? "queued" : undefined, counter_used: false, clarify_used: false, reminder_sent: false, ever_replied: false, reply_token: uid(), ...(p as Row) };
        if (this.t !== "invitations") { delete r.state; }
        rows.push(r);
        const err = constraints(this.t, r, rows);
        if (err) { rows.splice(rows.indexOf(r), 1); return { data: null, error: err }; }
        out.push(r);
      }
    } else {
      out = rows.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === "update") {
        for (const r of out) {
          const before = { ...r }; Object.assign(r, this.payload);
          const err = constraints(this.t, r, rows);
          if (err) { Object.assign(r, before); return { data: null, error: err }; }
        }
      }
    }
    if (this.orderBy) { const [k, a] = this.orderBy; out = [...out].sort((x, y) => (x[k] > y[k] ? 1 : -1) * (a ? 1 : -1)); }
    if (this.lim) out = out.slice(0, this.lim);
    const data = out.map((r) => ({ ...r }));
    if (this.mode === "single") return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: `expected 1 row in ${this.t}, got ${data.length}` } };
    if (this.mode === "maybe") return { data: data[0] ?? null, error: null };
    return { data, error: null };
  }
}
export type SupabaseClient = any;
export function createClient() {
  return { from: (t: string) => new Q(t), rpc: async () => ({ data: true }), auth: { getUser: async () => ({ data: { user: null } }) } };
}
