import type { Invitation, Settings } from "./types";
export const inr = (n: number | null | undefined) => (n == null ? "–" : "₹" + Math.round(n).toLocaleString("en-IN"));
export const inrShort = (n: number | null | undefined) => (n == null ? "–" : n >= 100000 ? `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)}L` : `₹${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k`);
export const time = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
export const dateTime = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function ago(s: string, now = Date.now()) {
  const m = Math.round((now - new Date(s).getTime()) / 60000);
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} h ${m % 60} min ago`;
  return `${Math.floor(h / 24)} d ago`;
}
export function duration(min: number) {
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
export const statusOf = (i: Invitation) => i.outcome ?? "LIVE";
export const statusLabel: Record<string, string> = { CONFIRMED: "Confirmed", DECLINED: "Declined", NO_RESPONSE: "No response", ESCALATED: "Needs you", LIVE: "In conversation" };
export const stateLabel: Record<string, string> = {
  queued: "Queued", awaiting_reply: "Invite sent, waiting", reminded: "Reminder sent, waiting", clarifying: "Asked to clarify",
  countered: "Counter-offer at max sent", awaiting_confirm: "Waiting for their yes", confirmed: "Confirmed", declined: "Declined",
  no_response: "No response", escalated: "Waiting on your decision",
};
export function nextStep(i: Invitation, s: Settings | null, now = Date.now()) {
  if (i.outcome) return money(i.outcome_reason);
  if (!i.waiting_since || !s) return stateLabel[i.state];
  const waited = (now - new Date(i.waiting_since).getTime()) / 60000;
  if (!i.reminder_sent) return `${stateLabel[i.state]}. Reminder in ${duration(Math.max(0, s.reminder_after_min - waited))}`;
  return `${stateLabel[i.state]}. Closes as no response in ${duration(Math.max(0, s.no_response_after_min - waited))}`;
}
/** Engine reasons carry raw rupee numbers ("₹22000"); show them the Indian way ("₹22,000"). */
export const money = (s: string | null | undefined) => (s ?? "").replace(/₹(\d{4,})/g, (_, n) => "₹" + Number(n).toLocaleString("en-IN"));
