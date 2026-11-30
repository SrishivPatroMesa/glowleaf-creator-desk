// Glowleaf negotiation engine.
// PURE FUNCTION: takes the invitation's current state + facts extracted from a reply,
// returns what to do. The language model never decides money; this file does.

export type State =
  | "queued" | "awaiting_reply" | "reminded" | "clarifying" | "countered"
  | "awaiting_confirm" | "confirmed" | "declined" | "no_response" | "escalated";

export type Outcome = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

export const TERMINAL: State[] = ["confirmed", "declined", "no_response", "escalated"];

export interface Extraction {
  intent: "accept" | "counter" | "decline" | "opt_out" | "question" | "unclear";
  fee: number | null;            // fee the creator names, in INR, if any
  commits_at_fee: boolean;       // creator clearly says they WILL do it at `fee`
  asks_exclusivity: boolean;
  asks_ad_usage: boolean;        // paid usage / whitelisting / reuse in ads
  other_terms: string[];         // other requests the brief does not cover
  summary: string;
}

export interface InvView {
  state: State;
  offered_fee: number | null;
  counter_used: boolean;
  clarify_used: boolean;
}

export interface Fees { standard: number; max: number }

export type EmailKind =
  | "confirm" | "agree" | "counter" | "decline" | "clarify" | "holding" | "escalation";

export interface Decision {
  next: State;
  outcome?: Outcome;
  reason: string;
  offered_fee?: number;
  agreed_fee?: number;
  asked_fee?: number;
  set_counter_used?: boolean;
  set_clarify_used?: boolean;
  suppress?: boolean;                 // add creator email to suppression list
  emails: EmailKind[];                // in send order
  ignore?: boolean;
}

export function decide(inv: InvView, fees: Fees, x: Extraction): Decision {
  if (TERMINAL.includes(inv.state)) {
    return { next: inv.state, reason: "Invitation already closed; reply logged only", emails: [], ignore: true };
  }

  // 1. Do-not-contact always wins. Nothing further is sent.
  if (x.intent === "opt_out") {
    return {
      next: "declined", outcome: "DECLINED", suppress: true, emails: [],
      reason: "Creator asked not to be emailed again",
    };
  }

  // 2. Terms outside the brief: neither agree nor refuse. Manager decides.
  const outOfBrief: string[] = [];
  if (x.asks_exclusivity) outOfBrief.push("exclusivity");
  if (x.asks_ad_usage) outOfBrief.push("reuse of content in ads");
  for (const t of x.other_terms ?? []) if (t && t.trim()) outOfBrief.push(t.trim());
  if (outOfBrief.length) {
    return {
      next: "escalated", outcome: "ESCALATED", emails: ["escalation", "holding"],
      asked_fee: x.fee ?? undefined,
      reason: `Creator asked for terms not in the brief: ${outOfBrief.join("; ")}`,
    };
  }

  // 3. Plain no.
  if (x.intent === "decline") {
    return { next: "declined", outcome: "DECLINED", emails: [], reason: "Creator declined" };
  }

  const fee = x.fee != null && Number.isFinite(x.fee) && x.fee > 0 ? Math.round(x.fee) : null;

  // 4. A clear yes.
  if (x.intent === "accept") {
    const target = fee ?? inv.offered_fee;
    if (target == null) return unclear(inv, "Said yes but no fee is on the table");
    if (target <= fees.max && (fee == null || fee === inv.offered_fee || x.commits_at_fee)) {
      return {
        next: "confirmed", outcome: "CONFIRMED", agreed_fee: target, emails: ["confirm"],
        reason: `Creator clearly accepted ₹${target}`,
      };
    }
    // "yes, but at X" without commitment, or above max -> handle as a counter
    return counter(inv, fees, target);
  }

  // 5. Asking for a different fee.
  if (x.intent === "counter") {
    if (fee == null) return unclear(inv, "Asked to negotiate but named no fee");
    return counter(inv, fees, fee);
  }

  // 6. Question / unclear.
  return unclear(inv, x.intent === "question" ? "Creator asked a question" : "Reply was unclear");
}

function counter(inv: InvView, fees: Fees, ask: number): Decision {
  if (ask <= fees.max) {
    // Within approval: agree to their number, but a deal only exists once they say yes to it.
    return {
      next: "awaiting_confirm", offered_fee: ask, asked_fee: ask, emails: ["agree"],
      reason: `Asked ₹${ask}, within approved max ₹${fees.max}; offered it, awaiting explicit yes`,
    };
  }
  if (!inv.counter_used) {
    return {
      next: "countered", offered_fee: fees.max, asked_fee: ask, set_counter_used: true, emails: ["counter"],
      reason: `Asked ₹${ask}, above max ₹${fees.max}; one counter-offer at the max`,
    };
  }
  return {
    next: "declined", outcome: "DECLINED", asked_fee: ask, emails: ["decline"],
    reason: `Still asked ₹${ask} after counter at max ₹${fees.max}; politely declined`,
  };
}

function unclear(inv: InvView, why: string): Decision {
  if (!inv.clarify_used) {
    return { next: "clarifying", set_clarify_used: true, emails: ["clarify"], reason: `${why}; asked once for clarification` };
  }
  return { next: "declined", outcome: "DECLINED", emails: [], reason: `${why} after one clarification; treated as no` };
}

// ---- Timers -----------------------------------------------------------------

export interface TimerView {
  state: State;
  reminder_sent: boolean;
  ever_replied: boolean;
  waiting_since: string | null;
  suppressed: boolean;
}

export type TimerAction =
  | { type: "none" }
  | { type: "remind" }
  | { type: "close"; reason: string };

export function timer(t: TimerView, now: Date, reminderMin: number, closeMin: number): TimerAction {
  if (TERMINAL.includes(t.state) || t.state === "queued" || !t.waiting_since) return { type: "none" };
  const waited = (now.getTime() - new Date(t.waiting_since).getTime()) / 60000;
  if (!t.reminder_sent) {
    if (waited < reminderMin) return { type: "none" };
    if (t.suppressed) return { type: "close", reason: "No reply; creator is on the do-not-email list so no reminder" };
    return { type: "remind" };
  }
  if (waited >= closeMin) {
    return {
      type: "close",
      reason: t.ever_replied ? "Stopped replying mid-conversation after one reminder" : "No reply after one reminder",
    };
  }
  return { type: "none" };
}
