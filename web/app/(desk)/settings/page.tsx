"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Settings } from "@/lib/types";
import { duration } from "@/lib/format";

const PRESETS = [
  { name: "Demo", r: 2, c: 2, note: "Reminder after 2 min, closed 2 min later. For walkthroughs." },
  { name: "Two-hour window", r: 45, c: 45, note: "Reminder at 45 min, closed by 90 min, summary inside 2 hours." },
  { name: "Realistic", r: 1440, c: 1440, note: "Reminder after a day, closed a day later." },
];

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { sb().from("settings").select("*").eq("id", 1).single().then(({ data }) => setS(data as Settings)); }, []);
  if (!s) return <p className="muted">Loading…</p>;
  const set = (p: Partial<Settings>) => setS({ ...s, ...p });

  async function save() {
    const { error } = await sb().from("settings").update({
      reminder_after_min: s!.reminder_after_min, no_response_after_min: s!.no_response_after_min, email_mode: s!.email_mode,
      from_address: s!.from_address, demo_redirect_to: s!.demo_redirect_to || null, inbound_domain: s!.inbound_domain || null, updated_at: new Date().toISOString(),
    }).eq("id", 1);
    setSaved(error ? `Not saved: ${error.message}` : "Saved. New timings apply to every open invitation from the next minute.");
  }

  return (
    <>
      <div className="head"><div><h1>Timing and email</h1><div className="sub">How long the desk waits, and how emails leave the building.</div></div></div>
      <section className="panel" style={{ padding: 22, display: "grid", gap: 20, maxWidth: 720 }}>
        <div>
          <h3 style={{ fontSize: 17, marginBottom: 10 }}>Follow-up timing</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            {PRESETS.map((p) => <button key={p.name} className={`btn ${s.reminder_after_min === p.r && s.no_response_after_min === p.c ? "primary" : ""}`} onClick={() => set({ reminder_after_min: p.r, no_response_after_min: p.c })} title={p.note}>{p.name}</button>)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div className="field"><label htmlFor="r">Send one reminder after (minutes)</label><input id="r" type="number" min={1} value={s.reminder_after_min} onChange={(e) => set({ reminder_after_min: Math.max(1, +e.target.value) })} /><small>{duration(s.reminder_after_min)} of silence</small></div>
            <div className="field"><label htmlFor="c">Then mark no response after (minutes)</label><input id="c" type="number" min={1} value={s.no_response_after_min} onChange={(e) => set({ no_response_after_min: Math.max(1, +e.target.value) })} /><small>Worst case, a creator closes {duration(s.reminder_after_min + s.no_response_after_min)} after their last email</small></div>
          </div>
        </div>
        <div>
          <h3 style={{ fontSize: 17, marginBottom: 10 }}>Sending</h3>
          <div style={{ display: "grid", gap: 14 }}>
            <div className="field"><label htmlFor="m">Email mode</label>
              <select id="m" value={s.email_mode} onChange={(e) => set({ email_mode: e.target.value as Settings["email_mode"] })}>
                <option value="log">Record only (nothing leaves; every email shows in the dashboard)</option>
                <option value="resend">Send through Resend</option>
              </select></div>
            <div className="field"><label htmlFor="f">From address</label><input id="f" value={s.from_address} onChange={(e) => set({ from_address: e.target.value })} /><small>Resend test mode only allows onboarding@resend.dev until your domain is verified</small></div>
            <div className="field"><label htmlFor="d">Demo: deliver every email to</label><input id="d" type="email" placeholder="you@yourcompany.com" value={s.demo_redirect_to ?? ""} onChange={(e) => set({ demo_redirect_to: e.target.value })} /><small>Resend test mode can only deliver to your own address. Leave empty in production.</small></div>
            <div className="field"><label htmlFor="i">Inbound reply domain</label><input id="i" placeholder="replies.glowleaf.in" value={s.inbound_domain ?? ""} onChange={(e) => set({ inbound_domain: e.target.value })} /><small>When set, creators reply to reply+token@this-domain, so replies match their thread even if the subject changes</small></div>
          </div>
        </div>
        {s.email_mode === "resend" && s.demo_redirect_to && <div className="notice info">Demo redirect is on: creators will not receive anything; you will get every email.</div>}
        {saved && <div className={`notice ${saved.startsWith("Not") ? "bad" : "good"}`}>{saved}</div>}
        <div><button className="btn primary" onClick={save}>Save settings</button></div>
      </section>
    </>
  );
}
