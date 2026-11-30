"use client";
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useCampaign, useNow } from "@/components/useDesk";
import { FeeRail } from "@/components/FeeRail";
import { InviteDrawer } from "@/components/InviteDrawer";
import { ago, dateTime, duration, inr, money, nextStep, statusLabel, statusOf, time } from "@/lib/format";
import type { Ev, Invitation, Message } from "@/lib/types";

type Tab = "pipeline" | "decisions" | "emails";

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { batch, creators, invs, msgs, events, settings, loaded } = useCampaign(id);
  const now = useNow(20000);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pipeline");
  const crOf = useMemo(() => new Map(creators.map((c) => [c.creator_id, c])), [creators]);

  if (!loaded) return <p className="muted">Loading campaign…</p>;
  if (!batch) return <div className="panel empty"><h2>Campaign not found</h2><Link className="btn" href="/">Back</Link></div>;
  if (batch.status === "rejected") return <Rejected b={batch} />;

  const total = invs.length;
  const done = invs.filter((i) => i.outcome).length;
  const by = (o: string) => invs.filter((i) => statusOf(i) === o);
  const confirmed = by("CONFIRMED"), escalated = by("ESCALATED"), live = by("LIVE");
  const spend = confirmed.reduce((s, i) => s + (i.agreed_fee ?? 0), 0);
  const ceiling = confirmed.reduce((s, i) => s + (crOf.get(i.creator_id)?.max_fee ?? 0), 0);
  const standard = confirmed.reduce((s, i) => s + (crOf.get(i.creator_id)?.standard_fee ?? 0), 0);
  const overMax = confirmed.filter((i) => (i.agreed_fee ?? 0) > (crOf.get(i.creator_id)?.max_fee ?? Infinity)).length;
  const elapsedMin = ((batch.completed_at ? new Date(batch.completed_at).getTime() : now) - new Date(batch.created_at).getTime()) / 60000;
  const campaign = invs[0]?.campaign ?? batch.filename;
  const managers = batch.manager_emails.join(", ");
  const current = invs.find((i) => i.id === open);

  return (
    <>
      <div className="head">
        <div>
          <h1>{campaign}</h1>
          <div className="sub">{batch.filename}, uploaded {dateTime(batch.created_at)}. Reporting to {managers}.</div>
        </div>
        <span className={`pill ${batch.status === "complete" ? "s-CONFIRMED" : "s-LIVE"}`}>
          {batch.status === "complete" ? `Closed in ${duration(elapsedMin)}` : `Running for ${duration(elapsedMin)}`}
        </span>
      </div>

      <section className="panel hero" aria-label="Who is accounted for">
        <div>
          <div className="count num">{done}<span>/{total}</span></div>
          <p className="lead">
            {done === total
              ? <>Every creator is accounted for. <em>Summary sent to {managers}{batch.summary_sent_at ? ` at ${time(batch.summary_sent_at)}` : ""}.</em></>
              : <>creators accounted for. <em>{live.length} still in conversation; the desk is handling them.</em></>}
          </p>
        </div>
        <div className="board">
          {invs.map((i) => {
            const c = crOf.get(i.creator_id); const st = statusOf(i);
            return (
              <button key={i.id} className={`tile ${st}`} onClick={() => setOpen(i.id)} aria-label={`${i.invite_id} ${c?.name}: ${statusLabel[st]}`}>
                <span className="id">{i.invite_id}</span>
                <span className="nm">{c?.name}</span>
                <span className="fee num">{st === "CONFIRMED" ? inr(i.agreed_fee) : statusLabel[st]}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel kpis" aria-label="Key numbers">
        <div className="kpi good"><div className="v num">{confirmed.length} locked</div><div className="l">{inr(spend)} committed</div><div className="h">{standard ? `${spend >= standard ? "+" : ""}${Math.round(((spend - standard) / standard) * 100)}% vs standard fees` : "No deals yet"}</div></div>
        <div className="kpi"><div className="v num">{overMax}</div><div className="l">Deals above approved max</div><div className="h">{ceiling ? `${inr(ceiling - spend)} headroom kept` : "Hard limit, enforced by the database"}</div></div>
        <div className={`kpi ${escalated.length ? "alert" : ""}`}><div className="v num">{escalated.length}</div><div className="l">Need your decision</div><div className="h">{escalated.length ? "Exclusivity, ad usage or other terms" : "Nothing waiting on you"}</div></div>
        <div className="kpi"><div className="v num">{live.length}</div><div className="l">In conversation</div><div className="h">{settings ? `Reminder after ${duration(settings.reminder_after_min)}` : ""}</div></div>
      </section>

      <div className="split">
        <section className="panel" aria-label="Invitations">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "pipeline"} className={tab === "pipeline" ? "on" : ""} onClick={() => setTab("pipeline")}>Creators<span className="count">{total}</span></button>
            <button role="tab" aria-selected={tab === "decisions"} className={tab === "decisions" ? "on" : ""} onClick={() => setTab("decisions")}>Your decisions<span className="count">{escalated.length}</span></button>
            <button role="tab" aria-selected={tab === "emails"} className={tab === "emails" ? "on" : ""} onClick={() => setTab("emails")}>Emails<span className="count">{msgs.length}</span></button>
          </div>
          {tab === "pipeline" && (
            <div className="scroll-x">
              <table className="pipe">
                <thead><tr><th>Invite</th><th>Creator</th><th>Status</th><th>Fee</th><th>Where it stands</th></tr></thead>
                <tbody>
                  {invs.map((i) => { const c = crOf.get(i.creator_id)!; const st = statusOf(i); return (
                    <tr key={i.id} onClick={() => setOpen(i.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(i.id)}>
                      <td className="num">{i.invite_id}</td>
                      <td className="who"><b>{c?.name}</b><span>{c?.niche}</span></td>
                      <td><span className={`pill s-${st}`}>{statusLabel[st]}</span></td>
                      <td>{c && <FeeRail inv={i} cr={c} />}</td>
                      <td className="next">{nextStep(i, settings, now)}</td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
          )}
          {tab === "decisions" && <Decisions invs={escalated} msgs={msgs} crOf={crOf} onOpen={setOpen} />}
          {tab === "emails" && <Emails msgs={msgs} invs={invs} onOpen={setOpen} />}
        </section>
        <Feed events={events} invs={invs} crOf={crOf} now={now} />
      </div>

      {current && crOf.get(current.creator_id) && <InviteDrawer inv={current} cr={crOf.get(current.creator_id)!} msgs={msgs} onClose={() => setOpen(null)} />}
    </>
  );
}

function Decisions({ invs, msgs, crOf, onOpen }: { invs: Invitation[]; msgs: Message[]; crOf: Map<string, any>; onOpen: (id: string) => void }) {
  if (!invs.length) return <div className="empty"><h2 style={{ fontSize: 20 }}>Nothing needs you</h2><p className="muted">When a creator asks for exclusivity, ad usage or anything the brief doesn&apos;t cover, it lands here and in your inbox.</p></div>;
  return (
    <div className="esc-list">
      {invs.map((i) => {
        const c = crOf.get(i.creator_id);
        const reply = [...msgs].reverse().find((m) => m.invitation_id === i.id && m.direction === "in");
        return (
          <article key={i.id} className="esc-card">
            <h4>{i.invite_id}: {c?.name}</h4>
            <div style={{ fontSize: 13.5 }}>{money(i.escalation_reason)}</div>
            <div className="muted num" style={{ fontSize: 12.5, marginTop: 4 }}>On the table {inr(i.offered_fee)}, approved max {inr(c?.max_fee)}{i.last_asked_fee ? `, they mentioned ${inr(i.last_asked_fee)}` : ""}</div>
            {reply && <blockquote>{reply.body}</blockquote>}
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => onOpen(i.id)}>Open conversation</button>
              <a className="btn" href={`mailto:${c?.email}?subject=${encodeURIComponent(`[${i.invite_id}] Re: ${i.campaign}`)}`}>Reply to {c?.name.split(" ")[0]}</a>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Emails({ msgs, invs, onOpen }: { msgs: Message[]; invs: Invitation[]; onOpen: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const list = [...msgs].reverse();
  return (
    <div>
      {list.map((m) => (
        <div key={m.id}>
          <div className="mail" onClick={() => m.invitation_id ? onOpen(m.invitation_id) : setSel(sel === m.id ? null : m.id)}>
            <span className="k">{time(m.created_at)}<br />{m.direction === "in" ? "received" : m.kind}</span>
            <span><span className="s">{m.direction === "in" ? `Reply from ${m.from_email}` : m.subject}</span><br /><span className="to">{m.direction === "out" ? `to ${m.to_email}` : (m.extraction?.summary ?? "")}</span></span>
            <span className="tag">{m.delivery}</span>
          </div>
          {sel === m.id && <pre style={{ whiteSpace: "pre-wrap", font: "inherit", fontSize: 13.5, padding: "4px 16px 16px 102px", margin: 0 }}>{m.body}</pre>}
        </div>
      ))}
      {!list.length && <p className="muted" style={{ padding: 16 }}>No emails yet.</p>}
      <p className="muted" style={{ fontSize: 12.5, padding: "10px 16px" }}>{invs.length} invitations. Click a creator email to open its thread; click the summary to read it.</p>
    </div>
  );
}

const EV_COLOR: Record<string, string> = { CONFIRMED: "var(--ok)", DECLINED: "var(--no)", NO_RESPONSE: "var(--quiet)", ESCALATED: "var(--esc)" };
function describe(e: Ev, inv?: Invitation, name?: string): [string, string] {
  const who = inv ? `${inv.invite_id} ${name ?? ""}`.trim() : "";
  switch (e.type) {
    case "uploaded": return [`List uploaded: ${e.detail.invitations} invitations`, "var(--ink-3)"];
    case "invited": return [`${who}: invite sent at ${inr(e.detail.fee)}`, "var(--live)"];
    case "reminded": return [`${who}: reminder sent`, "var(--amber)"];
    case "decision": return [`${who}: ${money(e.detail.reason)}`, EV_COLOR[e.detail.outcome] ?? "var(--live)"];
    case "closed": return [`${who}: ${money(e.detail.reason)}`, EV_COLOR[e.detail.outcome] ?? "var(--quiet)"];
    case "late_reply": return [`${who}: replied after closing; logged only`, "var(--ink-3)"];
    case "summary_sent": return [`Summary emailed to ${(e.detail.managers ?? []).join(", ")}`, "var(--ok)"];
    default: return [`${who} ${e.type}`, "var(--ink-3)"];
  }
}
function Feed({ events, invs, crOf, now }: { events: Ev[]; invs: Invitation[]; crOf: Map<string, any>; now: number }) {
  const byId = new Map(invs.map((i) => [i.id, i]));
  return (
    <aside className="panel feed" aria-label="Live activity">
      <h3>Live activity</h3>
      {events.length === 0 && <p className="muted" style={{ padding: "0 18px" }}>Nothing yet.</p>}
      {events.map((e) => {
        const inv = e.invitation_id ? byId.get(e.invitation_id) : undefined;
        const [txt, color] = describe(e, inv, inv ? crOf.get(inv.creator_id)?.name : undefined);
        return <div key={e.id} className="ev"><span className="dot" style={{ background: color }} /><div>{txt}<time dateTime={e.created_at}>{ago(e.created_at, now)}</time></div></div>;
      })}
    </aside>
  );
}

function Rejected({ b }: { b: { filename: string; created_at: string; errors: { where: string; problem: string }[]; manager_emails: string[] } }) {
  return (
    <>
      <div className="head"><div><h1>Upload rejected</h1><div className="sub">{b.filename}, {dateTime(b.created_at)}</div></div></div>
      <div className="notice bad" style={{ marginBottom: 16 }}>Nobody was emailed. {b.manager_emails.length ? `The problems below were sent to ${b.manager_emails.join(", ")}.` : "No valid manager email was found in the file, so this page is the only report."}</div>
      <section className="panel"><ul className="issues">{b.errors.map((e, i) => <li key={i}><b>{e.where}</b><span>{e.problem}</span></li>)}</ul></section>
      <p style={{ marginTop: 16 }}><Link className="btn primary" href="/upload">Upload a corrected list</Link></p>
    </>
  );
}
