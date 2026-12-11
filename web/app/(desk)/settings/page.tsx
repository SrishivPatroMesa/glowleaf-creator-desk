"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Settings } from "@/lib/types";
import { duration } from "@/lib/format";
import { Topbar } from "@/components/Topbar";

const PRESETS = [
  { name: "Demo", r: 2, c: 2, note: "Reminder after 2 min, closed 2 min later. For walkthroughs." },
  { name: "Two-hour window", r: 45, c: 45, note: "Reminder at 45 min, closed by 90 min, summary inside 2 hours." },
  { name: "Realistic", r: 1440, c: 1440, note: "Reminder after a day, closed a day later." },
];

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { sb().from("settings").select("*").eq("id", 1).single().then(({ data }) => setS(data as Settings)); }, []);
  if (!s) return <><Topbar trail={["Timing and email"]} /><div className="content muted">Loading…</div></>;
  const set = (p: Partial<Settings>) => { setS({ ...s, ...p }); setSaved(null); };

  async function save() {
    const { error } = await sb().from("settings").update({
      reminder_after_min: s!.reminder_after_min, no_response_after_min: s!.no_response_after_min, email_mode: s!.email_mode,
      from_address: s!.from_address, demo_redirect_to: s!.demo_redirect_to || null, inbound_domain: s!.inbound_domain || null, updated_at: new Date().toISOString(),
    }).eq("id", 1);
    setSaved(error ? `Not saved: ${error.message}` : "Saved. New timings apply to every open invitation from the next minute.");
  }

  return (
    <>
      <Topbar trail={["Timing and email"]} />
      <div className="content" style={{ maxWidth: 980 }}>
        <h1 style={{ fontSize: 26 }}>Timing and email</h1>
        <p className="muted" style={{ margin: "4px 0 18px" }}>How long the desk waits before following up, and how emails leave.</p>
        <section className="card" style={{ marginBottom: 14 }}>
          <div className="card-h"><h3>Follow-up timing</h3><span className="sub">Worst case a silent creator closes {duration(s.reminder_after_min + s.no_response_after_min)} after their last email</span></div>
          <div className="card-b">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 16 }}>
              {PRESETS.map((p) => <button key={p.name} className={`preset ${s.reminder_after_min === p.r && s.no_response_after_min === p.c ? "on" : ""}`} onClick={() => set({ reminder_after_min: p.r, no_response_after_min: p.c })}><b>{p.name}</b><span>{p.note}</span></button>)}
            </div>
            <div className="cols">
              <div className="field"><label htmlFor="r">Send one reminder after (minutes)</label><input id="r" type="number" min={1} value={s.reminder_after_min} onChange={(e) => set({ reminder_after_min: Math.max(1, +e.target.value) })} /><small>{duration(s.reminder_after_min)} of silence</small></div>
              <div className="field"><label htmlFor="c">Then mark as no response after (minutes)</label><input id="c" type="number" min={1} value={s.no_response_after_min} onChange={(e) => set({ no_response_after_min: Math.max(1, +e.target.value) })} /><small>{duration(s.no_response_after_min)} after the reminder</small></div>
            </div>
          </div>
        </section>
        <section className="card">
          <div className="card-h"><h3>Sending</h3><span className={`badge ${s.email_mode !== "log" ? "s-CONFIRMED" : "s-NO_RESPONSE"}`}>{s.email_mode !== "log" ? "Emails are sent" : "Record only"}</span></div>
          <div className="card-b" style={{ display: "grid", gap: 14 }}>
            <div className="field"><label htmlFor="m">Email mode</label>
              <select id="m" value={s.email_mode} onChange={(e) => set({ email_mode: e.target.value as Settings["email_mode"] })}>
                <option value="gmail">Send and receive through the Glowleaf Gmail inbox (live)</option>
                <option value="log">Record only: nothing leaves, every email shows in the dashboard</option>
                <option value="resend">Send through Resend</option>
              </select></div>
            <div className="cols">
              <div className="field"><label htmlFor="f">From address</label><input id="f" value={s.from_address} onChange={(e) => set({ from_address: e.target.value })} /><small>Resend test mode allows only onboarding@resend.dev until your domain is verified</small></div>
              <div className="field"><label htmlFor="d">Demo: deliver every email to</label><input id="d" type="email" placeholder="you@yourcompany.com" value={s.demo_redirect_to ?? ""} onChange={(e) => set({ demo_redirect_to: e.target.value })} /><small>Leave empty in production</small></div>
            </div>
            <div className="field"><label htmlFor="i">Inbound reply domain</label><input id="i" placeholder="replies.glowleaf.in" value={s.inbound_domain ?? ""} onChange={(e) => set({ inbound_domain: e.target.value })} /><small>Creators reply to reply+token@this-domain, so replies match their thread even if the subject changes</small></div>
            {s.email_mode === "resend" && s.demo_redirect_to && <div className="notice info">Demo redirect is on: creators receive nothing; every email goes to {s.demo_redirect_to}.</div>}
            {saved && <div className={`notice ${saved.startsWith("Not") ? "bad" : "good"}`}>{saved}</div>}
            <div><button className="btn primary" onClick={save}>Save settings</button></div>
          </div>
        </section>
      </div>
    </>
  );
}
