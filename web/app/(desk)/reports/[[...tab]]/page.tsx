"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAll } from "@/components/useAll";
import { useEntrance } from "@/components/Motion";
import { Topbar } from "@/components/Topbar";
import { Avatar } from "@/components/Avatar";
import { BarList, Kpi, PeriodTabs, SampleBanner, downloadCsv } from "@/components/ReportBits";
import { IcDownload } from "@/components/Icons";
import { aggregate, byCampaign, byCohort, byCreator, COHORTS, compact, joinRows, NEXT_HINT, type CohortKey, type Next, type Period } from "@/lib/insights";
import { duration, inr, inrShort, statusLabel } from "@/lib/format";

type Tab = "overview" | "campaigns" | "creators" | "cohorts";
const TABS: { k: Tab; label: string }[] = [{ k: "overview", label: "Overview" }, { k: "campaigns", label: "Campaigns" }, { k: "creators", label: "Creators" }, { k: "cohorts", label: "Cohorts" }];
const TARGET = 0.6; // conversion target shown as the dashed line
const pct = (v: number | null | undefined, signed = false) => v == null ? "–" : `${signed && v >= 0 ? "+" : ""}${Math.round(v * 100)}%`;
const NEXT_TONE: Record<Next, string> = { Rebook: "s-CONFIRMED", Keep: "s-LIVE", Renegotiate: "s-ESCALATED", "Review terms": "s-ESCALATED", "Try later": "s-NO_RESPONSE", "Don't contact": "s-DECLINED" };

export default function Reports() {
  const params = useParams<{ tab?: string[] }>();
  const tab = (params.tab?.[0] as Tab) ?? "overview";
  const d = useAll();
  const [period, setPeriod] = useState<Period>("all");
  const [cohort, setCohort] = useState<CohortKey>("size");
  const rows = useMemo(() => (d ? joinRows(d, period) : []), [d, period]);
  const ref = useEntrance<HTMLDivElement>(!!d, `${tab}-${period}-${cohort}`);
  const anySample = rows.some((r) => r.batch.is_sample);

  return (
    <>
      <Topbar trail={["Reports", TABS.find((t) => t.k === tab)?.label ?? "Overview"]} />
      <div className="content" ref={ref}>
        <SampleBanner show={anySample} />
        <section className="rhero" data-rise>
          <div>
            <h1>Reports</h1>
            <p>What every campaign cost, how many creators said yes, how close fees came to your approved ceilings, and who to book again.</p>
          </div>
          <nav className="rtabs" aria-label="Report sections">
            {TABS.map((t) => <Link key={t.k} href={t.k === "overview" ? "/reports" : `/reports/${t.k}`} className={tab === t.k ? "on" : ""}>{t.label}</Link>)}
          </nav>
        </section>
        <PeriodTabs value={period} onChange={setPeriod}>
          <button className="btn" onClick={() => exportTab(tab, rows, d?.suppressed ?? new Set(), cohort)}><IcDownload />CSV</button>
          <button className="btn" onClick={() => window.print()}>PDF</button>
        </PeriodTabs>
        {!d && <p className="muted">Loading reports…</p>}
        {d && !rows.length && <div className="card empty"><h2>Nothing in this period</h2><p className="muted">Pick a longer period, or upload a campaign.</p></div>}
        {d && !!rows.length && tab === "overview" && <Overview rows={rows} />}
        {d && !!rows.length && tab === "campaigns" && <Campaigns rows={rows} />}
        {d && !!rows.length && tab === "creators" && <Creators rows={rows} suppressed={d.suppressed} />}
        {d && !!rows.length && tab === "cohorts" && <Cohorts rows={rows} k={cohort} setK={setCohort} />}
      </div>
    </>
  );
}

function Overview({ rows }: { rows: ReturnType<typeof joinRows> }) {
  const a = aggregate(rows);
  const camps = byCampaign(rows);
  const top = Math.max(1, ...camps.map((c) => Math.max(c.spend, c.approved)));
  const best = [...byCohort(rows, "size")].filter((c) => c.invites >= 2).sort((x, y) => y.conversion - x.conversion)[0];
  return (
    <>
      <section className="kgrid">
        <Kpi label="Creator spend" value={inr(a.spend)} count={a.spend} fmt="inr" sub={`${a.deals} deals, ${a.creators} creators`} />
        <Kpi label="Deals locked" value={`${a.deals} of ${a.invites}`} sub={<><b>{pct(a.conversion)}</b> conversion, target {pct(TARGET)}</>} tone={a.conversion >= TARGET ? "good" : undefined} />
        <Kpi label="Paid vs standard fee" value={pct(a.premium, true)} count={a.premium != null ? Math.round(a.premium * 100) : undefined} fmt="signpct" sub="Average premium on closed deals" />
        <Kpi label="Kept under approved max" value={inr(a.headroom)} count={a.headroom} fmt="inr" sub={<><b className="up">{a.overMax}</b> deals above max, ever</>} tone="good" />
        <Kpi label="Reply rate" value={pct(a.replyRate)} count={Math.round(a.replyRate * 100)} fmt="pct" sub={a.avgReply != null ? `First reply in ${duration(a.avgReply)} on average` : "No replies yet"} />
        <Kpi label="Waiting on you" value={String(a.escalated)} count={a.escalated} sub="Terms outside the brief" tone={a.escalated ? "warn" : undefined} />
      </section>
      {best && <div className="callout" data-rise><b>{best.name}</b> creators said yes {pct(best.conversion)} of the time across {best.invites} invites, the best of any size. Lean on them for the next shortlist.</div>}
      <section className="card" data-rise>
        <div className="card-h"><h3>Spend against approved ceiling, by campaign</h3><span className="sub">Ceiling = sum of approved max fees for everyone invited</span></div>
        <div className="legend2"><span><i style={{ background: "var(--grad)" }} />Spend</span><span><i style={{ background: "color-mix(in srgb, var(--blue) 22%, transparent)" }} />Approved ceiling</span></div>
        <div className="cols-chart">
          {[...camps].reverse().map((c) => (
            <div className="cc" key={c.id} title={`${c.name}: spend ${inr(c.spend)}, ceiling ${inr(c.approved)}`}>
              <div className="cc-bars">
                <div className="cc-bar ceil" data-col style={{ height: `${(c.approved / top) * 100}%` }}><span>{inrShort(c.approved)}</span></div>
                <div className="cc-bar spend" data-col style={{ height: `${(c.spend / top) * 100}%` }}><span>{inrShort(c.spend)}</span></div>
              </div>
              <div className="cc-label"><b>{c.name}</b><small>{new Date(c.created).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}{c.sample ? ", sample" : ""}</small></div>
            </div>
          ))}
        </div>
      </section>
      <section className="cols" style={{ marginTop: 14 }}>
        <div className="card" data-rise>
          <div className="card-h"><h3>Where every invite ended</h3><span className="sub">{a.invites} invites</span></div>
          <div className="card-b">
            <div className="stackbar">{[["CONFIRMED", a.deals], ["ESCALATED", a.escalated], ["LIVE", a.live], ["DECLINED", a.declined], ["NO_RESPONSE", a.noResp]].map(([k, n]) => (n as number) ? <i key={k as string} data-bar className={`sb-${k}`} style={{ width: `${((n as number) / a.invites) * 100}%` }} title={`${statusLabel[k as string]}: ${n}`} /> : null)}</div>
            <div className="sb-legend">{[["CONFIRMED", a.deals], ["ESCALATED", a.escalated], ["LIVE", a.live], ["DECLINED", a.declined], ["NO_RESPONSE", a.noResp]].map(([k, n]) => <span key={k as string}><i className={`sb-${k}`} />{statusLabel[k as string]} <b className="num">{n}</b></span>)}</div>
          </div>
        </div>
        <div className="card" data-rise>
          <div className="card-h"><h3>Conversion by campaign</h3><span className="sub">Dashed line is your {pct(TARGET)} target</span></div>
          <div className="card-b"><BarList rows={camps.map((c) => ({ label: c.name, sub: c.status === "running" ? "still live" : undefined, value: c.conversion * 100, good: c.conversion >= TARGET, faded: c.status === "running" }))} target={TARGET * 100} max={100} fmt={(v) => `${Math.round(v)}%`} targetLabel="Target" /></div>
        </div>
      </section>
    </>
  );
}

function Campaigns({ rows }: { rows: ReturnType<typeof joinRows> }) {
  const camps = byCampaign(rows);
  return (
    <>
      <section className="card" data-rise>
        <div className="card-h"><h3>Conversion by campaign</h3><span className="sub">Deals ÷ invites. Dashed line is your {pct(TARGET)} target</span></div>
        <div className="card-b"><BarList rows={camps.map((c) => ({ label: c.name, sub: c.status === "running" ? "still live" : undefined, value: c.conversion * 100, good: c.conversion >= TARGET, faded: c.status === "running" }))} target={TARGET * 100} max={100} fmt={(v) => `${Math.round(v)}%`} /></div>
      </section>
      <section className="card" style={{ marginTop: 14 }} data-rise>
        <div className="card-h" style={{ paddingBottom: 12 }}><h3>Every campaign</h3><span className="sub">Open one for its live dashboard</span></div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Campaign</th><th>Status</th><th className="r">Invites</th><th className="r">Locked</th><th className="r">Conversion</th><th className="r">Spend</th><th className="r">Ceiling</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">Needs you</th><th className="r">Time to close</th></tr></thead>
            <tbody>{camps.map((c) => (
              <tr key={c.id} data-rise>
                <td><Link href={`/campaigns/${c.id}`} className="who" style={{ textDecoration: "none", minWidth: 180 }}><div><span className="nm">{c.name}</span><span className="sub">{new Date(c.created).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{c.sample ? <span className="tag grey">Sample</span> : null}</span></div></Link></td>
                <td><span className={`badge ${c.status === "running" ? "s-LIVE" : "s-NO_RESPONSE"}`}>{c.status === "running" ? "Live" : "Closed"}</span></td>
                <td className="r num">{c.invites}</td><td className="r num">{c.deals}</td>
                <td className="r num"><b style={{ color: c.conversion >= TARGET ? "var(--ok)" : "var(--no)" }}>{pct(c.conversion)}</b></td>
                <td className="r num">{inr(c.spend)}</td><td className="r num muted">{inr(c.approved)}</td>
                <td className="r num">{pct(c.premium, true)}</td><td className="r num">{pct(c.replyRate)}</td>
                <td className="r num" style={{ color: c.escalated ? "var(--esc)" : undefined }}>{c.escalated || "–"}</td>
                <td className="r num">{c.closeMin != null ? duration(c.closeMin) : "running"}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Creators({ rows, suppressed }: { rows: ReturnType<typeof joinRows>; suppressed: Set<string> }) {
  const list = byCreator(rows, suppressed).sort((a, b) => (b.deals - a.deals) || ((a.premium ?? 9) - (b.premium ?? 9)) || (b.replyRate - a.replyRate));
  const count = (n: Next) => list.filter((c) => c.next === n).length;
  return (
    <>
      <section className="kgrid four">
        <Kpi label="Rebook" value={String(count("Rebook"))} count={count("Rebook")} sub={NEXT_HINT.Rebook} tone="good" />
        <Kpi label="Keep" value={String(count("Keep"))} count={count("Keep")} sub={NEXT_HINT.Keep} />
        <Kpi label="Renegotiate or review" value={String(count("Renegotiate") + count("Review terms"))} sub="Above max, or terms outside the brief" tone="warn" />
        <Kpi label="Try later or drop" value={String(count("Try later") + count("Don't contact"))} sub="No reply, or asked not to be emailed" />
      </section>
      <section className="card" data-rise>
        <div className="card-h" style={{ paddingBottom: 12 }}><h3>Creator leaderboard</h3><span className="sub">Ranked on deals closed, then fee discipline, then reply rate</span></div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Creator</th><th className="r">Invites</th><th className="r">Deals</th><th className="r">Fees paid</th><th className="r">Avg fee</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">First reply</th><th>Last result</th><th>Next time</th></tr></thead>
            <tbody>{list.map((c) => (
              <tr key={c.key} data-rise style={{ cursor: "default" }}>
                <td><div className="who"><Avatar name={c.name} /><div><span className="nm">{c.name}</span><span className="sub">{c.handle ? `@${c.handle}` : c.email}<span className="tag grey">{c.size}</span><span className="tag">{c.niche}</span></span></div></div></td>
                <td className="r num">{c.invites}</td><td className="r num"><b>{c.deals}</b></td>
                <td className="r num">{inr(c.spend)}</td><td className="r num">{inr(c.avgFee)}</td>
                <td className="r num" style={{ color: (c.premium ?? 0) > 0.15 ? "var(--esc)" : undefined }}>{pct(c.premium, true)}</td>
                <td className="r num">{pct(c.replyRate)}</td><td className="r num">{c.avgReply != null ? duration(c.avgReply) : "–"}</td>
                <td><span className={`badge s-${c.last}`}>{statusLabel[c.last]}</span></td>
                <td><span className={`badge ${NEXT_TONE[c.next]}`} title={NEXT_HINT[c.next]}>{c.next}</span></td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Cohorts({ rows, k, setK }: { rows: ReturnType<typeof joinRows>; k: CohortKey; setK: (k: CohortKey) => void }) {
  const list = byCohort(rows, k);
  const ranked = list.filter((c) => c.invites >= 2).sort((a, b) => b.conversion - a.conversion);
  const label = COHORTS.find((c) => c.k === k)!.label;
  return (
    <>
      <div className="groupby" data-rise>
        <span className="muted">Group by</span>
        <div className="seg">{COHORTS.map((c) => <button key={c.k} className={k === c.k ? "on" : ""} onClick={() => setK(c.k)}>{c.label}</button>)}</div>
      </div>
      {ranked.length >= 2 && <div className="callout" data-rise><b>{ranked[0].name}</b> converted {pct(ranked[0].conversion)} of invites against {pct(ranked[ranked.length - 1].conversion)} for <b>{ranked[ranked.length - 1].name}</b>. Use it to shape the next shortlist; every fee is still negotiated on its own.</div>}
      <section className="card" data-rise>
        <div className="card-h"><h3>Conversion by {label.toLowerCase()}</h3><span className="sub">Dashed line is your {pct(TARGET)} target</span></div>
        <div className="card-b"><BarList rows={list.map((c) => ({ label: c.name, sub: `${c.invites} invites`, value: c.conversion * 100, good: c.conversion >= TARGET }))} target={TARGET * 100} max={100} fmt={(v) => `${Math.round(v)}%`} /></div>
      </section>
      <section className="card" style={{ marginTop: 14 }} data-rise>
        <div className="card-h" style={{ paddingBottom: 12 }}><h3>{label}</h3><span className="sub">{list.length} groups in this period</span></div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>{label}</th><th className="r">Invites</th><th className="r">Creators</th><th className="r">Deals</th><th className="r">Conversion</th><th className="r">Spend</th><th className="r">Avg fee</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">First reply</th></tr></thead>
            <tbody>{list.map((c) => (
              <tr key={c.name} data-rise style={{ cursor: "default" }}>
                <td><b>{c.name}</b></td><td className="r num">{c.invites}</td><td className="r num">{c.creators}</td><td className="r num">{c.deals}</td>
                <td className="r num"><b style={{ color: c.conversion >= TARGET ? "var(--ok)" : "var(--no)" }}>{pct(c.conversion)}</b></td>
                <td className="r num">{inr(c.spend)}</td><td className="r num">{c.deals ? inr(Math.round(c.spend / c.deals)) : "–"}</td>
                <td className="r num">{pct(c.premium, true)}</td><td className="r num">{pct(c.replyRate)}</td><td className="r num">{c.avgReply != null ? duration(c.avgReply) : "–"}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function exportTab(tab: Tab, rows: ReturnType<typeof joinRows>, suppressed: Set<string>, k: CohortKey) {
  if (tab === "creators") return downloadCsv("creators_report.csv", ["name", "email", "handle", "size", "niche", "invites", "deals", "fees_paid", "avg_fee", "vs_standard", "reply_rate", "next_time"],
    byCreator(rows, suppressed).map((c) => [c.name, c.email, c.handle, c.size, c.niche, c.invites, c.deals, c.spend, c.avgFee, c.premium != null ? Math.round(c.premium * 100) + "%" : "", Math.round(c.replyRate * 100) + "%", c.next]));
  if (tab === "cohorts") return downloadCsv(`cohorts_${k}.csv`, ["group", "invites", "creators", "deals", "conversion", "spend", "vs_standard", "reply_rate"],
    byCohort(rows, k).map((c) => [c.name, c.invites, c.creators, c.deals, Math.round(c.conversion * 100) + "%", c.spend, c.premium != null ? Math.round(c.premium * 100) + "%" : "", Math.round(c.replyRate * 100) + "%"]));
  return downloadCsv("campaigns_report.csv", ["campaign", "status", "uploaded", "invites", "deals", "conversion", "spend", "approved_ceiling", "vs_standard", "reply_rate", "escalated"],
    byCampaign(rows).map((c) => [c.name, c.status, c.created.slice(0, 10), c.invites, c.deals, Math.round(c.conversion * 100) + "%", c.spend, c.approved, c.premium != null ? Math.round(c.premium * 100) + "%" : "", Math.round(c.replyRate * 100) + "%", c.escalated]));
}
void compact;
