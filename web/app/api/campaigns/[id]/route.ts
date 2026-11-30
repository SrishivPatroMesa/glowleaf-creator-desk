import { j, rest, UUID } from "@/lib/server";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return j({ ok: false, error: "Unknown campaign id" }, 404);
  try {
    const [b] = await rest(`batches?id=eq.${id}&select=*`);
    if (!b) return j({ ok: false, error: "Unknown campaign id" }, 404);
    const invs = await rest(`invitations?batch_id=eq.${id}&select=invite_id,creator_id,state,outcome,outcome_reason,offered_fee,agreed_fee,last_asked_fee&order=invite_id`);
    const msgs = await rest(`messages?batch_id=eq.${id}&direction=eq.out&select=kind,to_email,subject,body,delivery,created_at&order=created_at`);
    const summary = msgs.find((m: any) => m.kind === "summary");
    const sorted = [...invs].sort((a: any, c: any) => a.invite_id.localeCompare(c.invite_id, undefined, { numeric: true }));
    return j({
      ok: true, batch_id: id, status: b.status, filename: b.filename, created_at: b.created_at, completed_at: b.completed_at,
      issues: b.errors ?? [],
      invitations: sorted.map((i: any) => ({ invite_id: i.invite_id, creator_id: i.creator_id, status: i.outcome ?? "IN_PROGRESS", state: i.state, agreed_fee: i.agreed_fee, offered_fee: i.offered_fee, reason: i.outcome_reason })),
      summary: summary ? { to: summary.to_email, subject: summary.subject, body: summary.body, lines: String(summary.body).split("\n") } : null,
      escalations: msgs.filter((m: any) => m.kind === "escalation").map((m: any) => ({ to: m.to_email, subject: m.subject, body: m.body })),
      validation_email: msgs.filter((m: any) => m.kind === "validation_error").map((m: any) => ({ to: m.to_email, subject: m.subject, body: m.body }))[0] ?? null,
      emails: msgs.map((m: any) => ({ kind: m.kind, to: m.to_email, subject: m.subject, delivery: m.delivery, at: m.created_at })),
    });
  } catch (e) {
    return j({ ok: false, error: (e as Error).message }, 500);
  }
}
