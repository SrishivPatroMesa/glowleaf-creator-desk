"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://yzawdjdltyfqfmochsks.supabase.co";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export function sb(): SupabaseClient {
  if (!client) client = createClient(SUPABASE_URL, ANON);
  return client;
}
export const configured = () => Boolean(ANON);

export async function callDesk(route: "upload" | "inbound", body: FormData | object) {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  const isForm = body instanceof FormData;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/desk/${route}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: ANON, ...(isForm ? {} : { "content-type": "application/json" }) },
    body: isForm ? body : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}
