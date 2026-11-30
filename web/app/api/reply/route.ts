import { desk, j, rest, UUID } from "@/lib/server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Simulate a creator's email reply: {"batch_id": "...", "invite_id": "INV-001", "text": "..."} or {"invitation_id": "...", "text": "..."} */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return j({ ok: false, error: "Send JSON: {\"batch_id\", \"invite_id\", \"text\"}" }, 400);
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) return j({ ok: false, error: "'text' (the creator's reply) is required" }, 400);
    let invitationId: string | null = typeof body.invitation_id === "string" && UUID.test(body.invitation_id) ? body.invitation_id : null;
    if (!invitationId) {
      if (!UUID.test(String(body.batch_id ?? "")) || !body.invite_id) return j({ ok: false, error: "Give 'batch_id' and 'invite_id', or 'invitation_id'" }, 400);
      const rows = await rest(`invitations?batch_id=eq.${body.batch_id}&invite_id=eq.${encodeURIComponent(String(body.invite_id))}&select=id`);
      invitationId = rows[0]?.id ?? null;
      if (!invitationId) return j({ ok: false, error: `No invitation ${body.invite_id} in that campaign` }, 404);
    }
    const { status, out } = await desk("inbound", { simulate: true, invitation_id: invitationId, text });
    const [inv] = await rest(`invitations?id=eq.${invitationId}&select=invite_id,state,outcome,agreed_fee,offered_fee,outcome_reason`);
    return j({ ...out, invitation: inv ? { invite_id: inv.invite_id, status: inv.outcome ?? "IN_PROGRESS", state: inv.state, agreed_fee: inv.agreed_fee, offered_fee: inv.offered_fee, reason: inv.outcome_reason } : null }, status);
  } catch (e) {
    return j({ ok: false, error: (e as Error).message }, 500);
  }
}
