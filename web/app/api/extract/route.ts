// Reads one creator reply with Claude (through Vercel AI Gateway, authenticated by this deployment's OIDC token)
// and returns only the facts it states. The decision engine in Supabase decides what to do; the model never does.
// Called by the Supabase edge function with the shared desk secret.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SECRET = process.env.DESK_SECRET ?? "";
const MODEL = process.env.EXTRACT_MODEL ?? "anthropic/claude-haiku-5.5";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

export async function POST(req: Request) {
  if (!SECRET || req.headers.get("x-desk-secret") !== SECRET) return json({ error: "Forbidden" }, 403);
  const token = process.env.AI_GATEWAY_API_KEY || req.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  if (!token) return json({ error: "No AI Gateway credential" }, 503);
  const { system, user, tool } = await req.json();
  const r = await fetch("https://ai-gateway.vercel.sh/v1/messages", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "x-api-key": token, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 700, system, tools: [tool], tool_choice: { type: "tool", name: tool.name }, messages: [{ role: "user", content: user }] }),
    signal: AbortSignal.timeout(25000),
  });
  const text = await r.text();
  if (!r.ok) return json({ error: `Gateway ${r.status}: ${text.slice(0, 300)}` }, 502);
  const data = JSON.parse(text);
  const block = (data.content ?? []).find((b: { type: string }) => b.type === "tool_use");
  if (!block) return json({ error: "No tool_use block" }, 502);
  return json({ ok: true, model: data.model ?? MODEL, input: block.input });
}
