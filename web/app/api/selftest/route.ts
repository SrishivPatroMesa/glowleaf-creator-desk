// TEMPORARY: builds test rosters server-side and sends them through POST /api/upload. Removed after verification.
import * as XLSX from "xlsx";
import { j } from "@/lib/server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const C = [{ creator_id: "C001", name: "Riya Kapoor", email: "riya.test@example.com", niche: "Skincare", standard_fee: 10000, max_fee: 14000 },
           { creator_id: "C002", name: "Arjun Test", email: "arjun.test@example.com", niche: "Grooming", standard_fee: 8000, max_fee: 11000 }];
const I = [{ invite_id: "INV-001", creator_id: "C001", campaign: "Selftest Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "manager@example.com" },
           { invite_id: "INV-002", creator_id: "C002", campaign: "Selftest Launch", deliverables: "1 Reel", post_deadline: "2026-12-15", manager_email: "manager@example.com" }];
function book(sheets: Record<string, object[]>) {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), n);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
const CASES: Record<string, () => Uint8Array> = {
  valid: () => book({ Creators: C, Invitations: I }),
  missing_sheet: () => book({ Creators: C }),
  unknown_creator: () => book({ Creators: C, Invitations: [{ ...I[0], creator_id: "C999" }] }),
  creator_no_email: () => book({ Creators: [{ ...C[0], email: "" }], Invitations: [I[0]] }),
  no_manager_email: () => book({ Creators: C, Invitations: [{ ...I[0], manager_email: "" }] }),
  not_excel: () => new TextEncoder().encode("this is not a spreadsheet"),
};
export async function GET(req: Request) {
  const name = new URL(req.url).searchParams.get("case") ?? "valid";
  const make = CASES[name]; if (!make) return j({ error: "unknown case", cases: Object.keys(CASES) }, 400);
  const fd = new FormData(); fd.append("file", new File([make()], `selftest_${name}.xlsx`));
  const r = await fetch(new URL("/api/upload", req.url), { method: "POST", body: fd });
  return j({ case: name, http: r.status, response: await r.json().catch(() => null) });
}
