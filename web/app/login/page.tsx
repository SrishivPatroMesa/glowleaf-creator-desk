"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sb, configured } from "@/lib/supabase";
import { Leaf } from "@/components/Leaf";

export default function Login() {
  const r = useRouter();
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [msg, setMsg] = useState<{ t: "bad" | "good"; s: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const a = sb().auth;
    const { error, data } = mode === "in"
      ? await a.signInWithPassword({ email, password: pw })
      : await a.signUp({ email, password: pw, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) return setMsg({ t: "bad", s: error.message });
    if (mode === "up" && !data.session) return setMsg({ t: "good", s: "Account created. Check your inbox to confirm your email, then sign in." });
    r.replace("/");
  }

  return (
    <div className="login">
      <form className="card" onSubmit={go}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Leaf className="brand-mark" />
          <div><h1 style={{ fontSize: 22 }}>Creator Desk</h1><div className="muted" style={{ fontSize: 13 }}>Glowleaf partnerships</div></div>
        </div>
        {!configured() && <div className="notice bad">NEXT_PUBLIC_SUPABASE_ANON_KEY is not set for this deployment.</div>}
        <div className="field"><label htmlFor="e">Work email</label><input id="e" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
        <div className="field"><label htmlFor="p">Password</label><input id="p" type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} /></div>
        {msg && <div className={`notice ${msg.t}`}>{msg.s}</div>}
        <button className="btn primary" disabled={busy} style={{ justifyContent: "center" }}>{mode === "in" ? "Sign in" : "Create account"}</button>
        <button type="button" className="btn" style={{ justifyContent: "center", border: 0 }} onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
        </button>
      </form>
    </div>
  );
}
