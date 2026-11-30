"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { callDesk } from "@/lib/supabase";
import { Topbar } from "@/components/Topbar";
import { IcDownload, IcUpload } from "@/components/Icons";

const COLS: [string, string, string][] = [
  ["Creators", "creator_id, name, email, niche", "Every creator must have an email"],
  ["Creators", "standard_fee, max_fee", "Max can't be below standard"],
  ["Invitations", "invite_id, creator_id", "Creator must be on the Creators sheet"],
  ["Invitations", "campaign, deliverables, post_deadline", "Deadline can't be in the past"],
  ["Invitations", "manager_email", "Where escalations and the summary go"],
];

export default function Upload() {
  const r = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [res, setRes] = useState<{ ok: boolean; batch_id?: string; issues?: { where: string; problem: string }[]; notified?: string[]; error?: string } | null>(null);
  const step = res && !res.ok ? 2 : file ? 2 : 1;

  async function go() {
    if (!file) return;
    setBusy(true); setRes(null);
    const fd = new FormData(); fd.append("file", file);
    try { const out = await callDesk("upload", fd); if (out.ok) r.push(`/campaigns/${out.batch_id}`); else setRes(out); }
    catch (e) { setRes({ ok: false, error: (e as Error).message }); }
    setBusy(false);
  }

  return (
    <>
      <Topbar trail={["Campaigns", "New campaign"]} />
      <div className="content" style={{ maxWidth: 1100 }}>
        <h1 style={{ fontSize: 26 }}>Start a campaign</h1>
        <p className="muted" style={{ margin: "4px 0 18px" }}>Upload the creator list. The whole file is checked first; if anything is wrong, nobody is emailed and you get the list of fixes.</p>
        <div className="steps">
          <div className={`step ${step === 1 ? "on" : ""}`}><i>1</i><div><b>Choose the file</b><span>Excel workbook, two sheets</span></div></div>
          <div className={`step ${step === 2 ? "on" : ""}`}><i>2</i><div><b>Check every row</b><span>Missing data stops the upload</span></div></div>
          <div className="step"><i>3</i><div><b>Invites go out</b><span>At each creator&apos;s standard fee</span></div></div>
        </div>
        <div className={`drop ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setRes(null); } }}>
          <div className="ico"><IcUpload /></div>
          <h2 style={{ fontSize: 19, marginBottom: 4 }}>{file ? file.name : "Drop the creator list here"}</h2>
          <p className="muted" style={{ margin: "0 0 16px" }}>{file ? `${(file.size / 1024).toFixed(1)} KB, ready to check` : "or choose it from your computer (.xlsx)"}</p>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} />
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button className="btn" onClick={() => input.current?.click()}>{file ? "Choose a different file" : "Choose file"}</button>
            {file && <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Checking and sending invites…" : "Check and send invites"}</button>}
          </div>
        </div>
        {res && !res.ok && (
          <section style={{ marginTop: 18 }}>
            {res.error ? <div className="notice bad">Upload failed: {res.error}</div> : <>
              <div className="notice bad" style={{ marginBottom: 12 }}><b>Nobody was emailed.</b> Fix {res.issues?.length === 1 ? "this problem" : `these ${res.issues?.length} problems`} and upload again.{res.notified?.length ? ` The same list was emailed to ${res.notified.join(", ")}.` : ""}</div>
              <div className="card"><ul className="issues">{res.issues?.map((i, n) => <li key={n}><b>{i.where}</b><span>{i.problem}</span></li>)}</ul></div>
            </>}
          </section>
        )}
        <div className="cols" style={{ marginTop: 18 }}>
          <section className="card">
            <div className="card-h"><h3>What the file needs</h3><a className="btn sm" href="/Glowleaf_Input_Template.xlsx" download><IcDownload />Template</a></div>
            <div className="card-b" style={{ padding: "12px 0 6px" }}>
              <table className="tbl ref"><thead><tr><th>Sheet</th><th>Columns</th><th>Rule</th></tr></thead>
                <tbody>{COLS.map(([s, c, rule]) => <tr key={c} style={{ cursor: "default" }}><td><span className="tag grey">{s}</span></td><td style={{ fontWeight: 600 }}>{c}</td><td className="muted">{rule}</td></tr>)}</tbody></table>
            </div>
          </section>
          <section className="card">
            <div className="card-h"><h3>How the desk negotiates</h3></div>
            <div className="card-b">
              <ul className="timeline">
                <li style={{ ["--c" as any]: "var(--blue)" }}><b>Offers the standard fee</b><span className="muted" style={{ display: "block" }}>Every creator is invited at their rate on file.</span></li>
                <li style={{ ["--c" as any]: "var(--live)" }}><b>Agrees up to the approved max</b><span className="muted" style={{ display: "block" }}>Above it, one counter at the max, then a polite no.</span></li>
                <li style={{ ["--c" as any]: "var(--esc)" }}><b>Sends you anything outside the brief</b><span className="muted" style={{ display: "block" }}>Exclusivity or ad usage is never agreed or refused for you.</span></li>
                <li style={{ ["--c" as any]: "var(--ok)" }}><b>Reports once</b><span className="muted" style={{ display: "block" }}>One summary email when every creator is accounted for.</span></li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
