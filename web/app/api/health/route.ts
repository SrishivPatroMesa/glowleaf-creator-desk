import { j, rest } from "@/lib/server";
export const dynamic = "force-dynamic";

/** Liveness check. Also reads the database, so the daily Vercel cron keeps the Supabase project active. */
export async function GET() {
  let database = "ok";
  let reminderMinutes: number | null = null;
  try { const [s] = await rest("settings?id=eq.1&select=reminder_after_min,no_response_after_min"); reminderMinutes = s?.reminder_after_min ?? null; }
  catch (e) { database = (e as Error).message; }
  return j({ ok: database === "ok", app: "Glowleaf Creator Desk", database, reminder_after_minutes: reminderMinutes, checked_at: new Date().toISOString(), endpoints: {
    upload: "POST /api/upload  (multipart/form-data, field 'file' = the .xlsx roster)",
    campaign: "GET  /api/campaigns/{batch_id}  (status, per-invite results, summary email, escalations)",
    reply: "POST /api/reply  {\"batch_id\": \"...\", \"invite_id\": \"INV-001\", \"text\": \"Yes, happy to do it\"}",
  } }, database === "ok" ? 200 : 503);
}
