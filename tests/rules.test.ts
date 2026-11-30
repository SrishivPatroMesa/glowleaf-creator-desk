import { viaRules, parseFee } from "../supabase/functions/_shared/extract.ts";
import { validateRoster } from "../supabase/functions/_shared/validate.ts";
import * as XLSX from "xlsx";
import fs from "node:fs";
const cases: [string, string, number|null][] = [
  ["Yes, happy to do it!", "accept", null],
  ["My rate for this is ₹18,000", "counter", 18000],
  ["Could you do 15k?", "counter", 15000],
  ["I'll do it for 12k, sounds good", "accept", 12000],
  ["Please stop emailing me", "opt_out", null],
  ["Not interested, thanks", "decline", null],
  ["Is the reel 30 or 60 seconds?", "question", null],
  ["hmm", "unclear", null],
  ["Yes but I need exclusivity for 3 months", "accept", null],
];
let f = 0;
for (const [txt, intent, fee] of cases) { const x = viaRules(txt); if (x.intent !== intent || x.fee !== fee) { f++; console.log("FAIL", txt, x); } }
console.log("excl flag:", viaRules("Yes but I need exclusivity").asks_exclusivity, "1.2 lakh:", parseFee("1.2 lakh"), "dec 15:", parseFee("post by Dec 15"));
const wb = XLSX.read(fs.readFileSync("/mnt/user-data/uploads/Glowleaf_Input_Template.xlsx"), { cellDates: true });
const sheets = Object.fromEntries(wb.SheetNames.map(n => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: "" })]));
const r = validateRoster(sheets as any);
console.log("template ok:", r.ok, r.issues, r.invitations[0]);
const bad = validateRoster({ Creators: [{ creator_id: "C1", name: "A", email: "", niche: "x", standard_fee: 100, max_fee: 50 }], Invitations: [{ invite_id: "INV-9", creator_id: "C9", campaign: "X", deliverables: "1 reel", post_deadline: "2027-01-01", manager_email: "" }] } as any);
console.log(bad.issues);
console.log(f ? `${f} rule cases failed` : "all rule cases pass");
