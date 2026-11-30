"use client";
import { useEffect, useRef, useState } from "react";
import type { Creator, Invitation, Message } from "@/lib/types";
import { dateTime, inr, money, statusLabel, statusOf, stateLabel } from "@/lib/format";
import { callDesk } from "@/lib/supabase";
import { FeeRail } from "./FeeRail";

const KIND: Record<string, string> = {
  invite: "Invitation", reminder: "Reminder", clarify: "Clarification", counter: "Counter-offer", agree: "Fee agreed, asks for yes",
  confirm: "Confirmation", decline: "Polite no", holding: "Holding reply", escalation: "Escalation to manager", reply: "Creator reply",
};
const SAMPLES = ["Yes, happy to do it!", "My rate for this is ₹13,000", "I usually charge 25k for a reel", "Sounds good but I'd need 3 months exclusivity", "Can you also run it as an ad? Usage is extra", "Please stop emailing me", "hmm let me think"];

export function InviteDrawer({ inv, cr, msgs, onClose }: { inv: Invitation; cr: Creator; msgs: Message[]; onClose: () => void }) {
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const thread = msgs.filter((m) => m.invitation_id === inv.id);
  const st = statusOf(inv);
  useEffect(() => { bodyRef.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [thread.length]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  async function sendReply() {
    if (!text.trim()) return;
    setBusy(true); setErr(null);
    try { await callDesk("inbound", { simulate: true, invitation_id: inv.id, text }); setText(""); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${inv.invite_id} ${cr.name}`}>
        <header>
          <button className="x" onClick={onClose} aria-label="Close">×</button>
          <div className="muted" style={{ fontSize: 13 }}>{inv.invite_id}, {cr.niche}</div>
          <h2 style={{ fontSize: 22, margin: "2px 0 8px" }}>{cr.name}</h2>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span className={`pill s-${st}`}>{statusLabel[st]}</span>
            <span className="muted" style={{ fontSize: 13 }}>{inv.outcome ? money(inv.outcome_reason) : stateLabel[inv.state]}</span>
          </div>
          <div style={{ marginTop: 12 }}><FeeRail inv={inv} cr={cr} /></div>
          <div className="muted num" style={{ fontSize: 12.5, marginTop: 4 }}>
            {inv.outcome === "CONFIRMED" ? `Agreed ${inr(inv.agreed_fee)}` : `On the table ${inr(inv.offered_fee)}`}, {cr.email}
          </div>
        </header>
        <div className="body" ref={bodyRef}>
          {thread.length === 0 && <p className="muted">No emails yet.</p>}
          {thread.map((m) => <Bubble key={m.id} m={m} />)}
        </div>
        <div className="sim">
          <label htmlFor="sim" style={{ fontSize: 13, fontWeight: 600 }}>Reply as {cr.name.split(" ")[0]} <span className="muted" style={{ fontWeight: 400 }}>(test replies without email)</span></label>
          {inv.outcome ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>This invitation is closed. Any later reply is logged and nothing more is sent.</p> : null}
          {!inv.outcome && <div className="quick">{SAMPLES.map((s) => <button key={s} type="button" onClick={() => setText(s)}>{s}</button>)}</div>}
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
      <div className="meta"><b>{KIND[m.kind] ?? m.kind}</b><span>{dateTime(m.created_at)}</span><span>{m.direction === "out" ? `to ${m.to_email}` : `from ${m.from_email}`}</span>{m.direction === "out" && <span className="tag">{m.delivery}</span>}</div>
      {m.subject && m.direction === "out" && <div className="subj">{m.subject}</div>}
      <pre>{m.body}</pre>
      {x && (
        <div className="chips">
          <span className="tag">intent: {x.intent}</span>
          {x.fee != null && <span className="tag num">fee named: {inr(x.fee)}{x.commits_at_fee ? " (committed)" : ""}</span>}
          {x.asks_exclusivity && <span className="tag" style={{ background: "var(--esc-soft)", color: "var(--esc)" }}>exclusivity</span>}
          {x.asks_ad_usage && <span className="tag" style={{ background: "var(--esc-soft)", color: "var(--esc)" }}>ad usage</span>}
          {(x.other_terms ?? []).map((t: string) => <span key={t} className="tag" style={{ background: "var(--esc-soft)", color: "var(--esc)" }}>{t}</span>)}
          <span className="tag">read by {x.parsed_by === "claude" ? "Claude" : "keyword rules"}</span>
        </div>
      )}
      {m.decision && <div className="decision">Decision: {money(m.decision.reason)}</div>}
      {m.error && <div className="decision" style={{ color: "var(--no)" }}>Delivery error: {m.error}</div>}
    </div>
  );
}
