"use client";
import { useEffect, useRef, useState } from "react";
import type { Creator, Invitation, Message, Settings } from "@/lib/types";
import { dateTime, inr, money, nextStep, statusLabel, statusOf } from "@/lib/format";
import { callDesk } from "@/lib/supabase";
import { FeeRail } from "./FeeRail";
import { Avatar } from "./Avatar";
import { IcMail } from "./Icons";

const KIND: Record<string, string> = {
  invite: "Invitation", reminder: "Reminder", clarify: "Clarification", counter: "Counter-offer", agree: "Fee agreed, asks for yes",
  confirm: "Confirmation", decline: "Polite no", holding: "Holding reply", escalation: "Escalation to manager", reply: "Creator reply",
};
const SAMPLES = ["Yes, happy to do it!", "My rate for this is ₹13,000", "I usually charge 25k for a reel", "Sounds good but I'd need 3 months exclusivity", "Can you also run it as an ad? Usage is extra", "Please stop emailing me", "hmm let me think"];
type T = "conv" | "time" | "details";

export function InviteDrawer({ inv, cr, msgs, settings, onClose }: { inv: Invitation; cr: Creator; msgs: Message[]; settings: Settings | null; onClose: () => void }) {
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<T>("conv");
  const bodyRef = useRef<HTMLDivElement>(null);
  const thread = msgs.filter((m) => m.invitation_id === inv.id);
  const st = statusOf(inv);
  useEffect(() => { bodyRef.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [thread.length, tab]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  async function sendReply() {
    if (!text.trim()) return;
    setBusy(true); setErr(null);
    try { await callDesk("inbound", { simulate: true, invitation_id: inv.id, text }); setText(""); setTab("conv"); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const rounds = thread.filter((m) => m.direction === "in").length;
  const headroom = inv.outcome === "CONFIRMED" && inv.agreed_fee != null ? cr.max_fee - inv.agreed_fee : null;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${cr.name}, ${inv.invite_id}`}>
        <div className="dh">
          <div className="cover"><button className="x" onClick={onClose} aria-label="Close">×</button></div>
          <div className="who-big">
            <Avatar name={cr.name} size={68} />
            <div>
              <h2>{cr.name}</h2>
              <div className="meta"><span className="tag">{cr.niche}</span><span>{inv.invite_id}</span><span>{cr.email}</span></div>
            </div>
          </div>
          <div style={{ padding: "12px 22px 0", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span className={`badge s-${st}`}>{statusLabel[st]}</span>
            <span className="muted" style={{ fontSize: 13 }}>{inv.outcome ? money(inv.outcome_reason) : nextStep(inv, settings)}</span>
          </div>
          <div className="stats">
            <div className="stat"><span>Standard</span><b className="num">{inr(cr.standard_fee)}</b></div>
            <div className="stat"><span>Approved max</span><b className="num">{inr(cr.max_fee)}</b></div>
            <div className="stat"><span>They asked</span><b className="num" style={{ color: inv.last_asked_fee && inv.last_asked_fee > cr.max_fee ? "var(--no)" : undefined }}>{inr(inv.last_asked_fee)}</b></div>
            <div className="stat"><span>{inv.outcome === "CONFIRMED" ? "Agreed" : inv.outcome ? "Last offer" : "On the table"}</span><b className="num" style={{ color: inv.outcome === "CONFIRMED" ? "var(--ok)" : "var(--blue-ink)" }}>{inr(inv.outcome === "CONFIRMED" ? inv.agreed_fee : inv.offered_fee)}</b></div>
            <div className="stat"><span>{headroom != null ? "Under max" : "Replies"}</span><b className="num">{headroom != null ? inr(headroom) : rounds}</b></div>
          </div>
          <div style={{ padding: "10px 22px 4px" }}><FeeRail inv={inv} cr={cr} /></div>
          <div className="tabs" role="tablist" style={{ marginTop: 6 }}>
            <button role="tab" aria-selected={tab === "conv"} className={tab === "conv" ? "on" : ""} onClick={() => setTab("conv")}>Conversation<span className="count">{thread.length}</span></button>
            <button role="tab" aria-selected={tab === "time"} className={tab === "time" ? "on" : ""} onClick={() => setTab("time")}>Timeline</button>
            <button role="tab" aria-selected={tab === "details"} className={tab === "details" ? "on" : ""} onClick={() => setTab("details")}>Details</button>
          </div>
        </div>

        <div className="body" ref={bodyRef}>
          {tab === "conv" && (thread.length ? thread.map((m) => <Bubble key={m.id} m={m} />) : <p className="muted">No emails yet.</p>)}
          {tab === "time" && (
            <ol className="timeline">
              {thread.map((m) => (
                <li key={m.id} style={{ ["--c" as any]: m.direction === "in" ? "var(--live)" : m.kind === "confirm" ? "var(--ok)" : m.kind === "escalation" ? "var(--esc)" : m.kind === "decline" ? "var(--no)" : "var(--blue)" }}>
                  <b>{m.direction === "in" ? "Creator replied" : KIND[m.kind] ?? m.kind}</b>
                  {m.decision?.reason && <div className="muted">{money(m.decision.reason)}</div>}
                  <time>{dateTime(m.created_at)}</time>
                </li>
              ))}
              {inv.closed_at && <li style={{ ["--c" as any]: "var(--ink)" }}><b>Closed as {statusLabel[st].toLowerCase()}</b><time>{dateTime(inv.closed_at)}</time></li>}
            </ol>
          )}
          {tab === "details" && (
            <div className="card" style={{ boxShadow: "none" }}>
              <div className="card-b brief" style={{ paddingTop: 16 }}>
                <div><span>Campaign</span><b>{inv.campaign}</b></div>
                <div><span>Deliverables</span><b>{inv.deliverables}</b></div>
                <div><span>Post by</span><b>{inv.post_deadline ?? "–"}</b></div>
                <div><span>Manager</span><b>{inv.manager_email}</b></div>
                <div><span>Creator ID</span><b>{cr.creator_id}</b></div>
                <div><span>Niche</span><b>{cr.niche}</b></div>
                <div><span>Counter-offer used</span><b>{inv.counter_used ? "Yes" : "No"}</b></div>
                <div><span>Clarification used</span><b>{inv.clarify_used ? "Yes" : "No"}</b></div>
                <div><span>Reminder sent</span><b>{inv.reminder_sent ? "Yes" : "No"}</b></div>
                <div><span>Invited</span><b>{dateTime(inv.created_at)}</b></div>
              </div>
              <div style={{ padding: "0 18px 18px" }}><a className="btn sm" href={`mailto:${cr.email}?subject=${encodeURIComponent(`[${inv.invite_id}] ${inv.campaign}`)}`}><IcMail />Email {cr.name.split(" ")[0]} directly</a></div>
            </div>
          )}
        </div>

        <div className="sim">
          <label htmlFor="sim" style={{ fontSize: 13, fontWeight: 700 }}>Reply as {cr.name.split(" ")[0]} <span className="muted" style={{ fontWeight: 400 }}>to test the desk without real email</span></label>
          {inv.outcome ? <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>This invitation is closed. Later replies are logged and nothing more is sent.</p>
            : <div className="quick">{SAMPLES.map((s) => <button key={s} type="button" onClick={() => setText(s)}>{s}</button>)}</div>}
          <textarea id="sim" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type what the creator writes back…" />
          {err && <div className="notice bad">{err}</div>}
          <div><button className="btn primary" onClick={sendReply} disabled={busy || !text.trim()}>{busy ? "Reading reply…" : "Send as creator"}</button></div>
        </div>
      </aside>
    </>
  );
}

function Bubble({ m }: { m: Message }) {
  const x = m.extraction;
  const cls = m.direction === "in" ? "in" : m.kind === "escalation" ? "mgr" : "out";
  return (
    <div className={`msg ${cls}`}>
      <div className="meta"><b>{KIND[m.kind] ?? m.kind}</b><span>{dateTime(m.created_at)}</span>{m.direction === "out" && <span className="tag grey">{m.delivery}</span>}</div>
      {m.subject && m.direction === "out" && <div className="subj">{m.subject}</div>}
      <pre>{m.body}</pre>
      {x && (
        <div className="chiprow">
          <span className="tag">Intent: {x.intent}</span>
          {x.fee != null && <span className="tag num">Fee named {inr(x.fee)}{x.commits_at_fee ? ", committed" : ""}</span>}
          {x.asks_exclusivity && <span className="tag warn">Exclusivity</span>}
          {x.asks_ad_usage && <span className="tag warn">Ad usage</span>}
          {(x.other_terms ?? []).map((t: string) => <span key={t} className="tag warn">{t}</span>)}
          <span className="tag grey">Read by {x.parsed_by === "claude" ? "Claude" : "keyword rules"}</span>
        </div>
      )}
      {m.decision && <div className="decision-note"><b>Desk decided:</b> {money(m.decision.reason)}</div>}
      {m.error && <div className="decision-note" style={{ color: "var(--no)" }}>Delivery error: {m.error}</div>}
    </div>
  );
}
