"use client";
import { PERIODS, type Period } from "@/lib/insights";

export function SampleBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return <div className="sample" role="note"><b>Sample data</b> Three fictional campaigns and creators are loaded so every report has something to show. Your own uploads appear alongside and replace them over time.</div>;
}

export function PeriodTabs({ value, onChange, children }: { value: Period; onChange: (p: Period) => void; children?: React.ReactNode }) {
  return (
    <div className="period">
      <div className="seg" role="tablist" aria-label="Period">
        {PERIODS.map((p) => <button key={p.k} role="tab" aria-selected={value === p.k} className={value === p.k ? "on" : ""} onClick={() => onChange(p.k)}>{p.label}</button>)}
      </div>
      <span className="muted" style={{ fontSize: 13 }}>{PERIODS.find((p) => p.k === value)?.hint}</span>
      <div style={{ flex: 1 }} />
      {children}
    </div>
  );
}

/** Horizontal bars against a dashed target line. */
export function BarList({ rows, target, max, fmt, targetLabel }: { rows: { label: string; sub?: string; value: number; good?: boolean; faded?: boolean }[]; target?: number; max?: number; fmt: (v: number) => string; targetLabel?: string }) {
  const top = Math.max(max ?? 0, target ?? 0, ...rows.map((r) => r.value)) * 1.08 || 1;
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div className="bl-row" key={r.label}>
          <div className="bl-label"><span>{r.label}</span>{r.sub && <small>{r.sub}</small>}</div>
          <div className="bl-track">
            <div data-bar className={`bl-fill ${r.good ? "good" : ""} ${r.faded ? "faded" : ""}`} style={{ width: `${(r.value / top) * 100}%` }} />
            {target != null && <div className="bl-target" style={{ left: `${(target / top) * 100}%` }} title={targetLabel} />}
          </div>
          <b className="num">{fmt(r.value)}</b>
        </div>
      ))}
    </div>
  );
}

export function Kpi({ label, value, count, fmt, sub, tone }: { label: string; value: string; count?: number; fmt?: string; sub?: React.ReactNode; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className="card kpi2" data-rise>
      <div className="l">{label}</div>
      <div className={`v num ${tone ?? ""}`} {...(count != null ? { "data-count": count, "data-fmt": fmt } : {})}>{value}</div>
      {sub && <div className="h">{sub}</div>}
    </div>
  );
}

export function downloadCsv(name: string, head: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob([[head, ...rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
}
