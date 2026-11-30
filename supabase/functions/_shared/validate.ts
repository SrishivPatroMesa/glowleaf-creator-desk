// Validates the uploaded roster. If ANY error is found, nothing is sent to creators.

export interface CreatorRow {
  creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number;
  // optional profile columns
  instagram_handle?: string | null; followers?: number | null; engagement_rate?: number | null; avg_views?: number | null; city?: string | null;
}
export interface InviteRow { invite_id: string; creator_id: string; campaign: string; deliverables: string; post_deadline: string | null; manager_email: string }
export interface ValidationIssue { where: string; problem: string }
export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  warnings: ValidationIssue[];   // worth knowing, but nothing in the brief says to stop for these
  creators: CreatorRow[];
  invitations: InviteRow[];
  managerEmails: string[];   // valid manager emails found anywhere, so we can report errors
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const str = (v: unknown) => (v == null ? "" : String(v).trim());

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = str(v).replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// "64K", "3.1L", "1.2M", "64,000" -> number; "" -> null; junk -> NaN
function count(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  const t = str(v).replace(/,/g, "").toLowerCase();
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(k|l|lakh|m|mn)?$/);
  if (!m) return NaN;
  const mult = { k: 1e3, l: 1e5, lakh: 1e5, m: 1e6, mn: 1e6 }[m[2] as "k"] ?? 1;
  return Math.round(parseFloat(m[1]) * mult);
}
// "2.6%", "2.6", or 0.026 -> percent number
function percent(v: unknown): number | null {
  if (v === "" || v == null) return null;
  const n = typeof v === "number" ? v : Number(str(v).replace("%", ""));
  if (!Number.isFinite(n)) return NaN;
  return n > 0 && n < 1 && !str(v).includes("%") ? Math.round(n * 10000) / 100 : Math.round(n * 100) / 100;
}

// Excel serial dates, JS Dates, or ISO-ish strings -> YYYY-MM-DD
function toDate(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  const s = str(v);
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** sheets: sheet name -> array of row objects keyed by the header text as written */
export function validateRoster(sheets: Record<string, Record<string, unknown>[]>, today = new Date()): ValidationResult {
  const issues: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const find = (want: string) => Object.keys(sheets).find((k) => norm(k) === want);
  const cName = find("creators");
  const iName = find("invitations");
  if (!cName) issues.push({ where: "Workbook", problem: 'Sheet "Creators" is missing' });
  if (!iName) issues.push({ where: "Workbook", problem: 'Sheet "Invitations" is missing' });

  const normalise = (rows: Record<string, unknown>[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), v])))
        .filter((r) => Object.values(r).some((v) => str(v) !== ""));

  const cRows = cName ? normalise(sheets[cName]) : [];
  const iRows = iName ? normalise(sheets[iName]) : [];

  const checkCols = (sheet: string, rows: Record<string, unknown>[], raw: Record<string, unknown>[], cols: string[]) => {
    const present = new Set<string>();
    for (const r of raw.slice(0, 1)) Object.keys(r).forEach((k) => present.add(norm(k)));
    rows.forEach((r) => Object.keys(r).forEach((k) => present.add(k)));
    const missing = cols.filter((c) => !present.has(c));
    if (raw.length && missing.length) issues.push({ where: `Sheet "${sheet}"`, problem: `Missing column(s): ${missing.join(", ")}` });
  };
  if (cName) checkCols(cName, cRows, sheets[cName], CREATOR_COLS);
  if (iName) checkCols(iName, iRows, sheets[iName], INVITE_COLS);

  // Creators
  const creators: CreatorRow[] = [];
  const seenC = new Set<string>();
  cRows.forEach((r, i) => {
    const at = `Creators row ${i + 2}`;
    const id = str(r.creator_id);
    const c: CreatorRow = {
      creator_id: id, name: str(r.name), email: str(r.email).toLowerCase(), niche: str(r.niche),
      standard_fee: num(r.standard_fee) ?? NaN, max_fee: num(r.max_fee) ?? NaN,
      instagram_handle: str(r.instagram_handle ?? r.handle ?? r.instagram).replace(/^@/, "") || null,
      followers: count(r.followers), engagement_rate: percent(r.engagement_rate ?? r.er), avg_views: count(r.avg_views),
      city: str(r.city ?? r.location) || null,
    };
    if (!id) issues.push({ where: at, problem: "creator_id is empty" });
    else if (seenC.has(id)) issues.push({ where: at, problem: `Duplicate creator_id ${id}` });
    seenC.add(id);
    const label = id ? `${at} (${id})` : at;
    if (!c.name) issues.push({ where: label, problem: "Name is empty" });
    if (!c.email) issues.push({ where: label, problem: "Email is missing" });
    else if (!EMAIL.test(c.email)) issues.push({ where: label, problem: `Email "${c.email}" is not a valid address` });
    if (!(c.standard_fee > 0)) issues.push({ where: label, problem: "standard_fee is missing or not a positive number" });
    if (!(c.max_fee > 0)) issues.push({ where: label, problem: "max_fee is missing or not a positive number" });
    if (c.standard_fee > 0 && c.max_fee > 0 && c.max_fee < c.standard_fee)
      issues.push({ where: label, problem: `max_fee (${c.max_fee}) is lower than standard_fee (${c.standard_fee})` });
    if (Number.isNaN(c.followers)) issues.push({ where: label, problem: `followers "${str(r.followers)}" is not a number (use 64000, 64K or 3.1L)` });
    if (Number.isNaN(c.avg_views)) issues.push({ where: label, problem: `avg_views "${str(r.avg_views)}" is not a number` });
    if (Number.isNaN(c.engagement_rate) || (c.engagement_rate != null && (c.engagement_rate < 0 || c.engagement_rate > 100)))
      issues.push({ where: label, problem: `engagement_rate "${str(r.engagement_rate ?? r.er)}" is not a percentage` });
    creators.push(c);
  });
  if (cName && cRows.length === 0) issues.push({ where: `Sheet "${cName}"`, problem: "No creators listed" });

  // Invitations
  const invitations: InviteRow[] = [];
  const managerEmails = new Set<string>();
  const seenI = new Set<string>();
  const seenPair = new Set<string>();
  const todayIso = today.toISOString().slice(0, 10);
  iRows.forEach((r, i) => {
    const at = `Invitations row ${i + 2}`;
    const inv: InviteRow = {
      invite_id: str(r.invite_id), creator_id: str(r.creator_id), campaign: str(r.campaign),
      deliverables: str(r.deliverables), post_deadline: toDate(r.post_deadline), manager_email: str(r.manager_email).toLowerCase(),
    };
    const label = inv.invite_id ? `${at} (${inv.invite_id})` : at;
    if (!inv.invite_id) issues.push({ where: at, problem: "invite_id is empty" });
    else if (seenI.has(inv.invite_id)) issues.push({ where: label, problem: `Duplicate invite_id ${inv.invite_id}` });
    seenI.add(inv.invite_id);
    if (!inv.creator_id) issues.push({ where: label, problem: "creator_id is empty" });
    else if (!seenC.has(inv.creator_id)) issues.push({ where: label, problem: `Creator ${inv.creator_id} is not on the Creators sheet` });
    const pair = `${inv.creator_id}|${inv.campaign.toLowerCase()}`;
    if (inv.creator_id && inv.campaign && seenPair.has(pair))
      warnings.push({ where: label, problem: `Creator ${inv.creator_id} is invited twice to "${inv.campaign}"` });
    seenPair.add(pair);
    if (!inv.campaign) issues.push({ where: label, problem: "Campaign / product is empty" });
    if (!inv.deliverables) issues.push({ where: label, problem: "Deliverables are empty" });
    if (!str(r.post_deadline)) issues.push({ where: label, problem: "Posting deadline is missing" });
    else if (!inv.post_deadline) issues.push({ where: label, problem: `Posting deadline "${str(r.post_deadline)}" is not a date` });
    else if (inv.post_deadline < todayIso) warnings.push({ where: label, problem: `Posting deadline ${inv.post_deadline} is already in the past` });
    if (!inv.manager_email) issues.push({ where: label, problem: "Manager email is missing" });
    else if (!EMAIL.test(inv.manager_email)) issues.push({ where: label, problem: `Manager email "${inv.manager_email}" is not valid` });
    else managerEmails.add(inv.manager_email);
    invitations.push(inv);
  });
  if (iName && iRows.length === 0) issues.push({ where: `Sheet "${iName}"`, problem: "No invitations listed" });

  return { ok: issues.length === 0, issues, warnings, creators, invitations, managerEmails: [...managerEmails] };
}
