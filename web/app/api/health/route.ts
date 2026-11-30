import { j } from "@/lib/server";
export const dynamic = "force-dynamic";
export function GET() {
  return j({ ok: true, app: "Glowleaf Creator Desk", endpoints: {
    upload: "POST /api/upload  (multipart/form-data, field 'file' = the .xlsx roster)",
    campaign: "GET  /api/campaigns/{batch_id}  (status, per-invite results, summary email, escalations)",
    reply: "POST /api/reply  {\"batch_id\": \"...\", \"invite_id\": \"INV-001\", \"text\": \"Yes, happy to do it\"}",
  } });
}
