"use client";
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useCampaign, useNow } from "@/components/useDesk";
import { FeeRail } from "@/components/FeeRail";
import { InviteDrawer } from "@/components/InviteDrawer";
import { Avatar } from "@/components/Avatar";
import { Ring, Donut } from "@/components/Charts";
import { Topbar } from "@/components/Topbar";
import { IcAlert, IcBell, IcCheck, IcClock, IcCopy, IcDownload, IcMail, IcReply, IcSearch, IcShield, IcWallet, IcX } from "@/components/Icons";
import { ago, dateTime, duration, inr, inrShort, money, nextStep, statusLabel, statusOf, time } from "@/lib/format";
import { campaignMetrics, summaryLines, toCsv } from "@/lib/metrics";
import type { Creator, Ev, Invitation, Message } from "@/lib/types";

type Tab = "creators" | "emails";
type Sort = "invite" | "fee" | "activity" | "status";
const FILTERS = [
  { k: "ALL", label: "All" }, { k: "LIVE", label: "In conversation", c: "var(--live)" }, { k: "CONFIRMED", label: "Confirmed", c: "var(--ok)" },
  { k: "ESCALATED", label: "Needs you", c: "var(--esc)" }, { k: "DECLINED", label: "Declined", c: "var(--no)" }, { k: "NO_RESPONSE", label: "No response", c: "var(--quiet)" },
];
const ORDER: Record<string, number> = { ESCALATED: 0, LIVE: 1, CONFIRMED: 2, DECLINED: 3, NO_RESPONSE: 4 };

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { batch, creators, invs, msgs, events, settings, loaded } = useCampaign(id);
  const now = useNow(20000);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("creators");
  const [q, setQ] = useState(""); const [f, setF] = useState("ALL"); const [niche, setNiche] = useState("ALL"); const [sort, setSort] = useState<Sort>("status");
  const [toast, setToast] = useState<string | null>(null);
  const crOf = useMemo(() => new Map(creators.map((c) => [c.creator_id, c])), [creators]);
  const lastAct = useMemo(() => { const m = new Map<string, string>(); for (const x of msgs) if (x.invitation_id) m.set(x.invitation_id, x.created_at); return m; }, [msgs]);
  const mailCount = useMemo(() => { const m = new Map<string, number>(); for (const x of msgs) if (x.invitation_id) m.set(x.invitation_id, (m.get(x.invitation_id) ?? 0) + 1); return m; }, [msgs]);

  if (!loaded) return <><Topbar trail={["Campaigns"]} /><div className="content"><div className="skel-hero" /><div className="skel-row">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skel-card" />)}</div><p className="sr" role="status">Loading campaign</p></div></>;
  if (!batch) return <><Topbar trail={["Campaigns", "Not found"]} /><div className="content"><div className="card empty"><h2>Campaign not found</h2><Link className="btn" href="/">Back to campaigns</Link></div></div></>;
  if (batch.status === "rejected") return <Rejected b={batch} />;

  const M = campaignMetrics(invs, crOf, msgs);
  const first = invs[0];
  const campaign = first?.campaign ?? batch.filename;
  const deadline = first?.post_deadline ? new Date(first.post_deadline + "T00:00:00") : null;
  const daysLeft = deadline ? Math.ceil((deadline.getTime() - now) / 86400000) : null;
  const elapsedMin = ((batch.completed_at ? new Date(batch.completed_at).getTime() : now) - new Date(batch.created_at).getTime()) / 60000;
  const niches = [...new Set(creators.map((c) => c.niche).filter(Boolean))];
  const counts: Record<string, number> = { ALL: invs.length };
  for (const i of invs) counts[statusOf(i)] = (counts[statusOf(i)] ?? 0) + 1;

  const ql = q.trim().toLowerCase();
  const rows = invs.filter((i) => {
    const c = crOf.get(i.creator_id);
    if (f !== "ALL" && statusOf(i) !== f) return false;
    if (niche !== "ALL" && c?.niche !== niche) return false;
    if (ql && ![i.invite_id, c?.name, c?.email, c?.niche].some((v) => v?.toLowerCase().includes(ql))) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "fee") return ((b.agreed_fee ?? b.offered_fee ?? 0) - (a.agreed_fee ?? a.offered_fee ?? 0));
    if (sort === "activity") return (lastAct.get(b.id) ?? "").localeCompare(lastAct.get(a.id) ?? "");
    if (sort === "status") return ORDER[statusOf(a)] - ORDER[statusOf(b)] || a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true });
    return a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true });
  });

  const flash = (s: string) => { setToast(s); setTimeout(() => setToast(null), 1800); };
  const exportCsv = () => {
    const blob = new Blob([toCsv(invs, crOf)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${campaign.replace(/\W+/g, "_")}_outreach.csv`; a.click();
  };
  const copySummary = async () => { await navigator.clipboard.writeText(`Creator outreach summary\n${summaryLines(invs)}`); flash("Summary copied"); };
  const current = invs.find((i) => i.id === open);
  const deals = [...invs].filter((i) => crOf.get(i.creator_id)).sort((a, b) => (crOf.get(b.creator_id)!.max_fee - crOf.get(a.creator_id)!.max_fee)).slice(0, 7);
  const maxMax = Math.max(1, ...deals.map((i) => crOf.get(i.creator_id)!.max_fee));

  return (
    <>
      <Topbar trail={["Campaigns", campaign]}>
        <button className="btn" onClick={copySummary}><IcCopy />Copy summary</button>
        <button className="btn" onClick={exportCsv}><IcDownload />Export CSV</button>
      </Topbar>
      <div className="content">
        {/* Banner */}
        <section className="hero" aria-label="Campaign overview">
          <div style={{ position: "relative", zIndex: 1 }}>
            <div className="eyebrow">
              <span className={`live ${batch.status === "complete" ? "done" : ""}`}>{batch.status === "complete" ? "Closed" : "Live"}</span>
              <span>{batch.status === "complete" ? `Every creator accounted for in ${duration(elapsedMin)}` : `Running for ${duration(elapsedMin)}`}</span>
            </div>
            <h1>{campaign}</h1>
            <div className="facts">
              <div className="fact"><span>Deliverables</span><b>{first?.deliverables ?? "–"}</b></div>
              <div className="fact"><span>Post by</span><b>{deadline ? deadline.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "–"}{daysLeft != null ? `, ${daysLeft >= 0 ? `${daysLeft} days left` : "passed"}` : ""}</b></div>
              <div className="fact"><span>Approved budget</span><b className="num">{inr(M.approvedAll)}</b></div>
              <div className="fact"><span>Reporting to</span><b>{batch.manager_emails.join(", ")}</b></div>
            </div>
          </div>
          <div className="hero-right">
            <div className="ring"><Ring value={M.done} total={M.total} /><div className="c"><div><b className="num">{M.done}/{M.total}</b><span>accounted for</span></div></div></div>
            <div className="legend">
              <div><i style={{ background: "#34D399" }} />{M.confirmed.length} confirmed</div>
              <div><i style={{ background: "#FBBF24" }} />{M.escalated.length} need you</div>
              <div><i style={{ background: "#93C5FD" }} />{M.live.length} in conversation</div>
              <div><i style={{ background: "#FDA4AF" }} />{M.declined.length + M.noResp.length} closed without a deal</div>
              <div className="av-stack" style={{ marginTop: 6 }}>{invs.slice(0, 6).map((i) => <Avatar key={i.id} name={crOf.get(i.creator_id)?.name ?? "?"} size={32} />)}{invs.length > 6 && <span className="av" style={{ ["--s" as any]: "32px", background: "rgba(255,255,255,.18)" }}>+{invs.length - 6}</span>}</div>
            </div>
          </div>
        </section>

        {/* KPIs */}
        <section className="kpis" aria-label="Key numbers">
          <div className="card kpi"><div className="l"><IcCheck />Deals locked</div><div className="v num">{M.confirmed.length}<span className="muted" style={{ fontSize: 16, fontWeight: 600 }}> / {M.total}</span></div><div className="h">{M.total ? Math.round((M.confirmed.length / M.total) * 100) : 0}% conversion</div></div>
          <div className="card kpi"><div className="l"><IcWallet />Committed spend</div><div className="v num">{inr(M.spend)}</div>
            <div className="meter" title="Committed vs approved budget"><i style={{ width: `${M.approvedAll ? (M.spend / M.approvedAll) * 100 : 0}%`, background: "var(--grad)" }} /></div>
            <div className="h">of {inrShort(M.approvedAll)} approved across all invites</div></div>
          <div className="card kpi"><div className="l"><IcShield />Above approved max</div><div className="v num" style={{ color: "var(--ok)" }}>{M.overMax}</div><div className="h">{M.maxOfConfirmed ? <><b className="up">{inr(M.maxOfConfirmed - M.spend)}</b> kept under ceilings</> : "Enforced by the database"}</div></div>
          <div className="card kpi"><div className="l"><IcReply />Reply rate</div><div className="v num">{M.total ? Math.round((M.replied / M.total) * 100) : 0}%</div><div className="h">{M.avgReplyMin != null ? <>Avg first reply in <b>{duration(M.avgReplyMin)}</b></> : "No replies yet"}</div></div>
          <div className={`card kpi ${M.escalated.length ? "warn" : ""}`}><div className="l"><IcAlert />Needs your decision</div><div className="v num" style={{ color: M.escalated.length ? "var(--esc)" : undefined }}>{M.escalated.length}</div><div className="h">{M.escalated.length ? "Terms outside the brief" : "Nothing waiting on you"}</div></div>
        </section>

        {/* Insights */}
        <section className="insights">
          <div className="card">
            <div className="card-h"><h3>Outreach funnel</h3><span className="sub">{M.emailsOut} emails sent</span></div>
            <div className="card-b funnel">
              {[["Invited", M.total], ["Replied", M.replied], ["Discussed fee", M.negotiated], ["Confirmed", M.confirmed.length]].map(([l, v]) => (
                <div className="row" key={l as string}><span>{l}</span><div className="track"><div className="fill" style={{ width: `${M.total ? ((v as number) / M.total) * 100 : 0}%` }} /></div><b className="num">{v}</b></div>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="card-h"><h3>Outcomes</h3><span className="sub">{M.done} of {M.total} closed</span></div>
            <div className="card-b donut-wrap">
              <Donut parts={[
                { label: "Confirmed", value: M.confirmed.length, color: "var(--ok)" }, { label: "Needs you", value: M.escalated.length, color: "var(--esc)" },
                { label: "In conversation", value: M.live.length, color: "var(--live)" }, { label: "Declined", value: M.declined.length, color: "var(--no)" },
                { label: "No response", value: M.noResp.length, color: "var(--quiet)" }]} />
              <div className="donut-legend">
                {[["Confirmed", M.confirmed.length, "var(--ok)"], ["Needs you", M.escalated.length, "var(--esc)"], ["In conversation", M.live.length, "var(--live)"], ["Declined", M.declined.length, "var(--no)"], ["No response", M.noResp.length, "var(--quiet)"]].map(([l, v, c]) => (
                  <div key={l as string}><i style={{ background: c as string }} />{l}<b className="num">{v}</b></div>))}
              </div>
            </div>
          </div>
          <div className="card">
            <div className="card-h"><h3>Fee position by creator</h3><span className="sub">Bar to approved max, solid = deal</span></div>
            <div className="card-b bars">
              {deals.map((i) => { const c = crOf.get(i.creator_id)!; const deal = i.outcome === "CONFIRMED" ? i.agreed_fee : null; return (
                <div className="row" key={i.id}>
                  <span>{c.name}</span>
                  <div className="track" title={`Standard ${inr(c.standard_fee)}, max ${inr(c.max_fee)}`}>
                    <div className="std" style={{ width: `${(c.max_fee / maxMax) * 100}%` }} />
                    {deal != null && <div className="deal" style={{ width: `${(deal / maxMax) * 100}%` }} />}
                  </div>
                  <b className="num">{deal != null ? inrShort(deal) : <span className="muted" style={{ fontWeight: 500 }}>{inrShort(c.max_fee)}</span>}</b>
                </div>); })}
            </div>
          </div>
        </section>

        {/* Main grid */}
        <div className="grid2">
          <section className="card" aria-label="Creators">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "creators"} className={tab === "creators" ? "on" : ""} onClick={() => setTab("creators")}>Creators<span className="count">{invs.length}</span></button>
              <button role="tab" aria-selected={tab === "emails"} className={tab === "emails" ? "on" : ""} onClick={() => setTab("emails")}>Email log<span className="count">{msgs.length}</span></button>
            </div>
            {tab === "creators" && <>
              <div className="toolbar">
                <label className="search"><IcSearch /><span className="sr">Search creators</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, invite ID" /></label>
                <select className="select" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Niche">
                  <option value="ALL">All niches</option>{niches.map((n) => <option key={n}>{n}</option>)}
                </select>
                <div className="grow" />
                <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
                  <option value="status">Sort: needs attention first</option><option value="invite">Sort: invite ID</option>
                  <option value="fee">Sort: fee, high to low</option><option value="activity">Sort: latest activity</option>
                </select>
              </div>
              <div className="toolbar" style={{ paddingTop: 10, paddingBottom: 10 }}>
                <div className="chips" role="group" aria-label="Filter by status">
                  {FILTERS.map((x) => <button key={x.k} className={`chip ${f === x.k ? "on" : ""}`} onClick={() => setF(x.k)}>{x.c && <i style={{ background: x.c }} />}{x.label}<span className="n">{counts[x.k] ?? 0}</span></button>)}
                </div>
              </div>
              <div className="scroll-x">
                <table className="tbl">
                  <thead><tr><th>Creator</th><th>Status</th><th>Fee range</th><th>Fee</th><th>Where it stands</th></tr></thead>
                  <tbody>
                    {rows.map((i) => { const c = crOf.get(i.creator_id)!; const st = statusOf(i); const fee = i.outcome === "CONFIRMED" ? i.agreed_fee : i.offered_fee; return (
                      <tr key={i.id} onClick={() => setOpen(i.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(i.id)}>
                        <td><div className="who"><Avatar name={c.name} status={st} /><div><span className="nm">{c.name}</span><span className="sub">{i.invite_id}<span className="tag grey">{c.niche}</span></span></div></div></td>
                        <td><span className={`badge s-${st}`}>{statusLabel[st]}</span></td>
                        <td><FeeRail inv={i} cr={c} /></td>
                        <td><span className={`money ${st === "CONFIRMED" ? "ok" : ""}`}>{inr(fee)}</span><div className="feesub">{st === "CONFIRMED" ? "agreed" : i.outcome ? "last offer" : "on the table"}</div></td>
                        <td className="next">{nextStep(i, settings, now)}<span className="when">{mailCount.get(i.id) ?? 0} emails{lastAct.get(i.id) ? `, last ${ago(lastAct.get(i.id)!, now)}` : ""}</span></td>
                      </tr>); })}
                    {!rows.length && <tr><td colSpan={5}><div className="empty"><h2>No creators match</h2><p className="muted">Clear the search or pick another status.</p><button className="btn" onClick={() => { setQ(""); setF("ALL"); setNiche("ALL"); }}>Clear filters</button></div></td></tr>}
                  </tbody>
                </table>
              </div>
            </>}
            {tab === "emails" && <Emails msgs={msgs} onOpen={setOpen} />}
          </section>

          <div className="stack">
            <Decisions invs={M.escalated} msgs={msgs} crOf={crOf} onOpen={setOpen} />
            <section className="card">
              <div className="card-h"><h3>Campaign brief</h3></div>
              <div className="card-b brief">
                <div><span>Product</span><b>{campaign}</b></div>
                <div><span>Creators invited</span><b>{M.total}</b></div>
                <div><span>Deliverables</span><b>{first?.deliverables}</b></div>
                <div><span>Post by</span><b>{deadline?.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) ?? "–"}</b></div>
                <div><span>Source file</span><b style={{ wordBreak: "break-all" }}>{batch.filename}</b></div>
                <div><span>Uploaded</span><b>{dateTime(batch.created_at)}</b></div>
                <div><span>Reminder after</span><b>{settings ? duration(settings.reminder_after_min) : "–"}</b></div>
                <div><span>Email mode</span><b>{settings?.email_mode && settings.email_mode !== "log" ? "Live email" : "Record only"}</b></div>
              </div>
            </section>
            <Feed events={events} invs={invs} crOf={crOf} now={now} />
          </div>
        </div>
      </div>
      {current && crOf.get(current.creator_id) && <InviteDrawer inv={current} cr={crOf.get(current.creator_id)!} msgs={msgs} settings={settings} onClose={() => setOpen(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Decisions({ invs, msgs, crOf, onOpen }: { invs: Invitation[]; msgs: Message[]; crOf: Map<string, Creator>; onOpen: (id: string) => void }) {
  return (
    <section className="card" aria-label="Your decisions">
      <div className="card-h" style={{ paddingBottom: 12 }}><h3>Your decisions</h3><span className={`badge ${invs.length ? "s-ESCALATED" : "s-CONFIRMED"}`}>{invs.length ? `${invs.length} waiting` : "All clear"}</span></div>
      {!invs.length && <p className="muted" style={{ margin: "0 18px 16px", fontSize: 13 }}>Exclusivity, ad usage and other terms outside the brief land here and in your inbox.</p>}
      {invs.map((i) => { const c = crOf.get(i.creator_id)!; const reply = [...msgs].reverse().find((m) => m.invitation_id === i.id && m.direction === "in"); return (
        <article key={i.id} className="decision">
          <h4><Avatar name={c.name} size={28} />{c.name}<span className="muted" style={{ fontWeight: 500, fontSize: 12 }}>{i.invite_id}</span></h4>
          <p>{money(i.escalation_reason)}</p>
          <div className="chips" style={{ marginTop: 8 }}><span className="tag grey num">On table {inr(i.offered_fee)}</span><span className="tag grey num">Max {inr(c.max_fee)}</span>{i.last_asked_fee ? <span className="tag warn num">Asked {inr(i.last_asked_fee)}</span> : null}</div>
          {reply && <blockquote>{reply.body}</blockquote>}
          <div className="acts">
            <button className="btn sm" onClick={() => onOpen(i.id)}>Open conversation</button>
            <a className="btn sm primary" href={`mailto:${c.email}?subject=${encodeURIComponent(`[${i.invite_id}] Re: ${i.campaign}`)}`}><IcMail />Reply to {c.name.split(" ")[0]}</a>
          </div>
        </article>); })}
    </section>
  );
}

function Emails({ msgs, onOpen }: { msgs: Message[]; onOpen: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const list = [...msgs].reverse();
  return (
    <div>
      {list.map((m) => (
        <div key={m.id}>
          <div className="mail" onClick={() => (m.invitation_id ? onOpen(m.invitation_id) : setSel(sel === m.id ? null : m.id))}>
            <span className="k">{time(m.created_at)}<br />{m.direction === "in" ? "Received" : m.kind}</span>
            <span><span className="s">{m.direction === "in" ? `Reply from ${m.from_email}` : m.subject}</span><br /><span className="to">{m.direction === "out" ? `To ${m.to_email}` : (m.extraction?.summary ?? "")}</span></span>
            <span className={`tag ${m.direction === "in" ? "" : "grey"}`}>{m.delivery}</span>
          </div>
          {sel === m.id && <pre style={{ whiteSpace: "pre-wrap", font: "inherit", fontSize: 13, padding: "4px 18px 16px 124px", margin: 0, color: "var(--ink-2)" }}>{m.body}</pre>}
        </div>
      ))}
      {!list.length && <div className="empty"><h2>No emails yet</h2></div>}
    </div>
  );
}

const EV: Record<string, [string, React.ReactNode]> = {
  CONFIRMED: ["var(--ok)", <IcCheck key="c" />], DECLINED: ["var(--no)", <IcX key="x" />], NO_RESPONSE: ["var(--quiet)", <IcClock key="k" />], ESCALATED: ["var(--esc)", <IcAlert key="a" />],
};
function describe(e: Ev, inv?: Invitation, name?: string): [string, string, React.ReactNode] {
  const who = inv ? `${name ?? inv.invite_id}` : "";
  const out = EV[e.detail?.outcome] ?? ["var(--live)", <IcReply key="r" />];
  switch (e.type) {
    case "uploaded": return [`List uploaded with ${e.detail.invitations} invitations`, "var(--blue)", <IcMail key="m" />];
    case "invited": return [`${who} invited at ${inr(e.detail.fee)}`, "var(--blue)", <IcMail key="m" />];
    case "reminded": return [`${who} sent a reminder`, "var(--esc)", <IcBell key="b" />];
    case "decision": return [`${who}: ${money(e.detail.reason)}`, out[0], out[1]];
    case "closed": return [`${who}: ${money(e.detail.reason)}`, out[0], out[1]];
    case "late_reply": return [`${who} replied after closing, logged only`, "var(--quiet)", <IcReply key="r" />];
    case "summary_sent": return [`Summary emailed to ${(e.detail.managers ?? []).join(", ")}`, "var(--ok)", <IcCheck key="c" />];
    default: return [`${who} ${e.type}`, "var(--quiet)", <IcClock key="k" />];
  }
}
function Feed({ events, invs, crOf, now }: { events: Ev[]; invs: Invitation[]; crOf: Map<string, Creator>; now: number }) {
  const byId = new Map(invs.map((i) => [i.id, i]));
  return (
    <section className="card" aria-label="Live activity">
      <div className="card-h"><h3>Live activity</h3><span className="sub">{events.length} events</span></div>
      <div className="feed">
        {!events.length && <p className="muted" style={{ padding: "8px 18px" }}>Nothing yet.</p>}
        {events.map((e) => { const inv = e.invitation_id ? byId.get(e.invitation_id) : undefined; const [txt, color, icon] = describe(e, inv, inv ? crOf.get(inv.creator_id)?.name : undefined); return (
          <div key={e.id} className="ev"><span className="ic" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>{icon}</span><div>{txt}<time dateTime={e.created_at}>{ago(e.created_at, now)}</time></div></div>); })}
      </div>
    </section>
  );
}

function Rejected({ b }: { b: { filename: string; created_at: string; errors: { where: string; problem: string }[]; manager_emails: string[] } }) {
  return (
    <>
      <Topbar trail={["Campaigns", "Upload rejected"]} />
      <div className="content">
        <h1 style={{ fontSize: 26, marginBottom: 4 }}>Upload rejected</h1>
        <p className="muted" style={{ marginTop: 0 }}>{b.filename}, {dateTime(b.created_at)}</p>
        <div className="notice bad" style={{ marginBottom: 16 }}><b>Nobody was emailed.</b> {b.manager_emails.length ? `The problems below were sent to ${b.manager_emails.join(", ")}.` : "No valid manager email was found in the file, so this page is the only report."}</div>
        <section className="card"><ul className="issues">{b.errors.map((e, i) => <li key={i}><b>{e.where}</b><span>{e.problem}</span></li>)}</ul></section>
        <p style={{ marginTop: 16 }}><Link className="btn primary" href="/upload">Upload a corrected list</Link></p>
      </div>
    </>
  );
}
