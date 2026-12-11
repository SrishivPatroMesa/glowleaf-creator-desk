export type Outcome = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export type State = "queued" | "awaiting_reply" | "reminded" | "clarifying" | "countered" | "awaiting_confirm" | "confirmed" | "declined" | "no_response" | "escalated";
export interface Batch { id: string; filename: string; is_sample?: boolean; status: "rejected" | "running" | "complete"; errors: { where: string; problem: string }[]; manager_emails: string[]; created_at: string; completed_at: string | null; summary_sent_at: string | null }
export interface Creator { batch_id: string; creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number; instagram_handle?: string | null; followers?: number | null; engagement_rate?: number | null; avg_views?: number | null; city?: string | null }
export interface Invitation {
  id: string; batch_id: string; invite_id: string; creator_id: string; campaign: string; deliverables: string; post_deadline: string | null;
  manager_email: string; state: State; outcome: Outcome | null; outcome_reason: string | null; offered_fee: number | null; agreed_fee: number | null;
  last_asked_fee: number | null; counter_used: boolean; clarify_used: boolean; reminder_sent: boolean; ever_replied: boolean;
  escalation_reason: string | null; waiting_since: string | null; closed_at: string | null; created_at: string;
}
export interface Message {
  id: string; batch_id: string; invitation_id: string | null; direction: "in" | "out"; kind: string; to_email: string | null; from_email: string | null;
  subject: string | null; body: string | null; extraction: any; decision: any; delivery: string; error: string | null; created_at: string;
}
export interface Ev { id: number; batch_id: string; invitation_id: string | null; type: string; detail: any; created_at: string }
export interface Settings { reminder_after_min: number; no_response_after_min: number; email_mode: "log" | "resend" | "gmail"; from_address: string; demo_redirect_to: string | null; inbound_domain: string | null }
