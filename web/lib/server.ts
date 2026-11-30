// Server-side helpers for the public API routes (no secrets: the anon key is public and RLS is read-only).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://yzawdjdltyfqfmochsks.supabase.co";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const H = { apikey: ANON, Authorization: `Bearer ${ANON}` };

export const j = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });

export async function rest<T = any>(path: string): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: H, cache: "no-store" });
  if (!r.ok) throw new Error(`Database read failed (${r.status})`);
  return r.json();
}

export async function desk(route: "upload" | "inbound", body: FormData | object) {
  const isForm = body instanceof FormData;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/desk/${route}`, {
    method: "POST", cache: "no-store",
    headers: { ...H, ...(isForm ? {} : { "content-type": "application/json" }) },
    body: isForm ? body : JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({ error: `Backend returned HTTP ${r.status}` }));
  return { status: r.status, out };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
