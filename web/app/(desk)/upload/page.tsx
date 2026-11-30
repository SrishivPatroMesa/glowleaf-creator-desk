"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { callDesk } from "@/lib/supabase";

export default function Upload() {
  const r = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [res, setRes] = useState<{ ok: boolean; batch_id?: string; issues?: { where: string; problem: string }[]; notified?: string[]; error?: string } | null>(null);

  async function go() {
    if (!file) return;
    setBusy(true); setRes(null);
    const fd = new FormData(); fd.append("file", file);
    try {
      const out = await callDesk("upload", fd);
      if (out.ok) r.push(`/campaigns/${out.batch_id}`); else setRes(out);
    } catch (e) { setRes({ ok: false, error: (e as Error).message }); }
    setBusy(false);
  }

  return (
    <>
      <div className="head"><div><h1>Upload a creator list</h1><div className="sub">The whole file is checked first. If anything is wrong, nobody is emailed and you get the list of fixes.</div></div>
        <a className="btn" href="/Glowleaf_Input_Template.xlsx" download>Download the template</a></div>
      <div className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setRes(null); } }}>
        <h2 style={{ fontSize: 20, marginBottom: 6 }}>{file ? file.name : "Drop the Excel file here"}</h2>
        <p className="muted" style={{ margin: "0 0 16px" }}>{file ? `${(file.size / 1024).toFixed(1)} KB, ready to check` : "Two sheets: Creators and Invitations"}</p>
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} />
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button className="btn" onClick={() => input.current?.click()}>{file ? "Choose a different file" : "Choose file"}</button>
          {file && <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Checking and sending invites…" : "Check and send invites"}</button>}
        </div>
      </div>
      {res && !res.ok && (
        <section style={{ marginTop: 20 }}>
          {res.error ? <div className="notice bad">Upload failed: {res.error}</div> : <>
            <div className="notice bad" style={{ marginBottom: 12 }}>
              <b>Nobody was emailed.</b> Fix {res.issues?.length === 1 ? "this problem" : `these ${res.issues?.length} problems`} and upload again.
              {res.notified?.length ? ` The same list was emailed to ${res.notified.join(", ")}.` : ""}
            </div>
            <div className="panel"><ul className="issues">{res.issues?.map((i, n) => <li key={n}><b>{i.where}</b><span>{i.problem}</span></li>)}</ul></div>
          </>}
        </section>
      )}
    </>
  );
}
