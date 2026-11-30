export function Ring({ value, total, size = 128 }: { value: number; total: number; size?: number }) {
  const r = size / 2 - 9, c = 2 * Math.PI * r, p = total ? value / total : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="10" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round"
        strokeDasharray={`${c * p} ${c}`} style={{ transition: "stroke-dasharray .8s ease" }} />
    </svg>
  );
}

export function Donut({ parts, size = 132 }: { parts: { label: string; value: number; color: string }[]; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = size / 2 - 12, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")} style={{ flex: "none" }}>
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth="16" />
        {parts.filter((p) => p.value).map((p) => {
          const len = (p.value / total) * c; const off = acc; acc += len;
          return <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} />;
        })}
      </g>
      <text x="50%" y="47%" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="24" fill="var(--ink)">{parts.reduce((s, p) => s + p.value, 0)}</text>
      <text x="50%" y="62%" textAnchor="middle" fontSize="11" fill="var(--ink-3)">creators</text>
    </svg>
  );
}
