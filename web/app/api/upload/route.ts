import { desk, j } from "@/lib/server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Accepts the roster as multipart (field "file", or the first file field) or as a raw .xlsx body. */
export async function POST(req: Request) {
  try {
    const type = req.headers.get("content-type") ?? "";
    let file: File | null = null;
    if (type.includes("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      if (!form) return j({ ok: false, status: "rejected", issues: [{ where: "Request", problem: "Could not read the form data" }] }, 400);
      const f = form.get("file") ?? [...form.values()].find((v) => v instanceof File) ?? null;
      file = f instanceof File ? f : null;
    } else {
      const buf = await req.arrayBuffer();
      if (buf.byteLength) file = new File([buf], req.headers.get("x-filename") ?? "roster.xlsx");
    }
    if (!file || file.size === 0)
      return j({ ok: false, status: "rejected", issues: [{ where: "Request", problem: "No file received. Send the roster as multipart/form-data in a field named 'file'." }], emails_to_creators: 0 }, 400);
    const fd = new FormData(); fd.append("file", file, file.name || "roster.xlsx");
    const { status, out } = await desk("upload", fd);
    const base = new URL(req.url).origin;
    if (out?.batch_id) { out.campaign_url = `${base}/campaigns/${out.batch_id}`; out.results_url = `${base}/api/campaigns/${out.batch_id}`; }
    return j(out, status === 200 ? (out.ok ? 200 : 422) : status);
  } catch (e) {
    return j({ ok: false, status: "error", error: (e as Error).message }, 500);
  }
}

export function GET() {
  return j({ ok: false, error: "Use POST with multipart/form-data and a field named 'file' containing the .xlsx roster." }, 405);
}
