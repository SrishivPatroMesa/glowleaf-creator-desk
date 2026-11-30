import { tables } from "./fake-supabase.ts";
import { startBatch, handleReply, runTimers } from "../../supabase/functions/_shared/core.ts";

const bid = "batch-1";
tables.batches.push({ id: bid, filename: "E2E.xlsx", status: "running" });
const cr = [
  ["C001","Riya Kapoor","riya@example.com",10000,14000],["C002","Arjun Mehta","arjun@example.com",8000,11000],
  ["C003","Sana Qureshi","sana@example.com",12000,16000],["C004","Kabir Rao","kabir@example.com",9000,12000],
  ["C005","Meher Shah","meher@example.com",7000,9500],["C006","Tara Iyer","tara@example.com",11000,15000],
  ["C007","Dev Malhotra","dev@example.com",6000,8000],["C008","Nisha Rao","nisha@example.com",9000,12000],
] as const;
for (const [id, name, email, s, m] of cr) tables.batch_creators.push({ batch_id: bid, creator_id: id, name, email, niche: "Skincare", standard_fee: s, max_fee: m });
tables.suppressions.push({ email: "nisha@example.com", reason: "earlier campaign" });  // opted out before
cr.forEach(([id], i) => tables.invitations.push({ id: `inv-${i + 1}`, batch_id: bid, invite_id: `INV-00${i + 1}`, creator_id: id, campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "manager@example.com", state: "queued", counter_used: false, clarify_used: false, reminder_sent: false, ever_replied: false, reply_token: `tok${i}` }));

const inv = (k: string) => tables.invitations.find((i) => i.invite_id === k)!;
const reply = (k: string, t: string) => handleReply(inv(k).id, "creator", `Re: [${k}]`, t, "test");

await startBatch(bid);
await reply("INV-001", "Yes, happy to do it!");
await reply("INV-002", "My rate for this is ₹10,500");
await reply("INV-002", "Yes, works for me");
await reply("INV-003", "My rate is 25k for a reel");
await reply("INV-003", "Sorry, I'd still need 22k, could you do 22k?");
await reply("INV-004", "Sounds good but I'd need category exclusivity for 3 months");
await reply("INV-006", "Please stop emailing me");
await reply("INV-007", "hmm");
await reply("INV-007", "maybe, will see");
await reply("INV-001", "Actually can we do 20k?"); // late reply after confirm: must be ignored

// Force INV-005 through the clock: no reply -> one reminder -> no response
const back = (m: number) => { inv("INV-005").waiting_since = new Date(Date.now() - m * 60000).toISOString(); };
back(2); await runTimers(); back(2); await runTimers(); await runTimers();

console.log("\n=== FINAL STATES ===");
for (const i of tables.invitations) console.log(i.invite_id.padEnd(8), String(i.outcome).padEnd(12), String(i.agreed_fee ?? "-").padEnd(6), "|", i.outcome_reason);
console.log("\n=== OUTBOX (subjects) ===");
for (const m of tables.messages.filter((m) => m.direction === "out")) console.log(m.kind.padEnd(17), m.to_email.padEnd(22), m.subject);
const sum = tables.messages.find((m) => m.kind === "summary");
console.log("\n=== SUMMARY EMAIL ===\nSubject:", sum?.subject, "\n" + sum?.body);
console.log("\nbatch:", tables.batches[0].status, "| suppressions:", tables.suppressions.map((s) => s.email).join(", "));

const exp: Record<string, [string, number | null]> = { "INV-001": ["CONFIRMED", 10000], "INV-002": ["CONFIRMED", 10500], "INV-003": ["DECLINED", null], "INV-004": ["ESCALATED", null], "INV-005": ["NO_RESPONSE", null], "INV-006": ["DECLINED", null], "INV-007": ["DECLINED", null], "INV-008": ["DECLINED", null] };
let bad = 0;
for (const [k, [o, f]] of Object.entries(exp)) if (inv(k).outcome !== o || (inv(k).agreed_fee ?? null) !== f) { bad++; console.log("MISMATCH", k, inv(k).outcome, inv(k).agreed_fee); }
const outs = tables.messages.filter((m) => m.direction === "out");
if (outs.some((m) => m.to_email === "nisha@example.com" && m.delivery !== "suppressed")) { bad++; console.log("Emailed suppressed creator!"); }
if (outs.filter((m) => m.to_email === "tara@example.com").length !== 1) { bad++; console.log("Opt-out creator got more emails"); }
if (outs.filter((m) => m.kind === "reminder").length !== 1) { bad++; console.log("Wrong reminder count"); }
if (outs.filter((m) => m.kind === "summary").length !== 1) { bad++; console.log("Wrong summary count"); }
if (!outs.filter((m) => m.invitation_id).every((m) => m.subject.startsWith(`[${tables.invitations.find((i) => i.id === m.invitation_id)!.invite_id}]`))) { bad++; console.log("Subject prefix rule broken"); }
console.log(bad ? `\n${bad} CHECKS FAILED` : "\nALL E2E CHECKS PASSED");
