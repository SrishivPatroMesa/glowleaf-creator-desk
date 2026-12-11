import { viaRules } from "../supabase/functions/_shared/extract.ts";
import { decide } from "../supabase/functions/_shared/engine.ts";
const fees = { standard: 8000, max: 10000 };
const st = { state: "awaiting_reply", offered_fee: 8000, counter_used: false, clarify_used: false } as any;
const ctr = { state: "countered", offered_fee: 10000, counter_used: true, clarify_used: false } as any;
const cl = { state: "clarifying", offered_fee: 8000, counter_used: false, clarify_used: true } as any;
const C: [string, any, string][] = [
 ["Yes, I'm in!", st, "CONFIRMED 8000"], ["Sounds good, count me in.", st, "CONFIRMED 8000"],
 ["Happy to collaborate at the offered fee.", st, "CONFIRMED 8000"], ["I accept.", st, "CONFIRMED 8000"],
 ["Let's do it", st, "CONFIRMED 8000"], ["Works for me 👍", st, "CONFIRMED 8000"], ["Absolutely, looking forward!", st, "CONFIRMED 8000"],
 ["Yes", st, "CONFIRMED 8000"], ["yes please", st, "CONFIRMED 8000"], ["Okay", st, "CONFIRMED 8000"],
 ["Could you do 9,000?", st, "CONFIRMED 9000"], ["I'd do it for 9500", st, "CONFIRMED 9500"], ["My fee would be ₹9,000", st, "CONFIRMED 9000"],
 ["Can we settle at 9k?", st, "CONFIRMED 9000"], ["I charge 15000 per reel", st, "countered"], ["My rate is ₹20,000", st, "countered"],
 ["I'd need at least 18k for this.", st, "countered"], ["Interested, but my fee is INR 12,000.", st, "countered"],
 ["Okay, 10000 works", ctr, "CONFIRMED 10000"], ["Fine, deal.", ctr, "CONFIRMED 10000"], ["Ok", ctr, "CONFIRMED 10000"],
 ["No, I need 15k minimum", ctr, "DECLINED"], ["Still need 15000.", ctr, "DECLINED"], ["Sorry, I can't go below 14000", ctr, "DECLINED"],
 ["Not interested", st, "DECLINED"], ["No thanks", st, "DECLINED"], ["I'll pass", st, "DECLINED"],
 ["Sorry, my calendar is full this month", st, "DECLINED"], ["Can't take this up right now", st, "DECLINED"], ["No", st, "DECLINED"],
 ["Please don't email me again", st, "DECLINED(optout)"], ["Unsubscribe me", st, "DECLINED(optout)"], ["Stop sending these emails", st, "DECLINED(optout)"],
 ["Remove me from your list", st, "DECLINED(optout)"],
 ["Would this require exclusivity?", st, "ESCALATED"], ["I can only do it if it's exclusive", st, "ESCALATED"],
 ["I don't work with competing brands for 3 months, is that needed?", st, "ESCALATED"],
 ["Will you be running my content as paid ads?", st, "ESCALATED"], ["Usage rights for ads cost extra", st, "ESCALATED"],
 ["Yes, but I want exclusivity of 2 months and 12k", st, "ESCALATED"], ["Can you whitelist my handle?", st, "ESCALATED"],
 ["Hmm", st, "clarifying"], ["Let me think about it", st, "clarifying"], ["Maybe", st, "clarifying"], ["What is this about?", st, "clarifying"],
 ["Who is this?", st, "clarifying"], ["?", st, "clarifying"], ["asdfgh", cl, "DECLINED"], ["Maybe later", cl, "DECLINED"],
 ["Yes!", cl, "CONFIRMED 8000"],
];
let f = 0;
for (const [t, s, want] of C) {
  const x = viaRules(t); const d = decide(s, fees, x);
  const got = d.outcome ? (d.outcome + (d.outcome === "CONFIRMED" ? " " + d.agreed_fee : d.suppress ? "(optout)" : "")) : d.next;
  if (got !== want) { f++; console.log("FAIL", JSON.stringify(t), "got", got, "want", want, x.intent, x.fee); }
}
console.log(`${C.length - f}/${C.length} pass`);
