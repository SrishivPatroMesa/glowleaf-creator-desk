// Deterministic initials avatar in the blue family, with an optional status dot.
const HUES: [string, string][] = [
  ["#1E40AF", "#60A5FA"], ["#0E7490", "#22D3EE"], ["#4338CA", "#818CF8"], ["#1D4ED8", "#38BDF8"],
  ["#0F766E", "#2DD4BF"], ["#6D28D9", "#A78BFA"], ["#0369A1", "#7DD3FC"], ["#3730A3", "#60A5FA"],
];
export function Avatar({ name, size = 36, status }: { name: string; size?: number; status?: string }) {
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = HUES[h % HUES.length];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  const dot = status ? { CONFIRMED: "var(--ok)", DECLINED: "var(--no)", NO_RESPONSE: "var(--quiet)", ESCALATED: "var(--esc)", LIVE: "var(--live)" }[status] : undefined;
  return (
    <span className={`av ${dot ? "av-ring" : ""}`} style={{ ["--s" as any]: `${size}px`, ["--c" as any]: dot, background: `linear-gradient(135deg, ${a}, ${b})` }} aria-hidden="true">
      {initials}
    </span>
  );
}
