"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { sb } from "@/lib/supabase";
import { Leaf } from "@/components/Leaf";
import { useBatches } from "@/components/useDesk";

const COLORS: Record<string, string> = { CONFIRMED: "var(--ok)", ESCALATED: "var(--esc)", DECLINED: "var(--no)", NO_RESPONSE: "var(--quiet)", LIVE: "var(--live)" };

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  const r = useRouter(); const path = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    sb().auth.getSession().then(({ data }) => {
      if (!data.session) r.replace("/login"); else { setEmail(data.session.user.email ?? ""); setReady(true); }
    });
    const { data: sub } = sb().auth.onAuthStateChange((_e, s) => { if (!s) r.replace("/login"); });
    return () => sub.subscription.unsubscribe();
  }, [r]);
  if (!ready) return null;
  return <Shell email={email} path={path}>{children}</Shell>;
}

function Shell({ email, path, children }: { email: string | null; path: string; children: React.ReactNode }) {
  const { batches, invs } = useBatches();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><Leaf className="brand-mark" /><div><b>Creator Desk</b><small>Glowleaf</small></div></div>
        <nav aria-label="Main">
          <Link className={`navlink ${path === "/upload" ? "active" : ""}`} href="/upload">Upload a creator list</Link>
          <Link className={`navlink ${path === "/settings" ? "active" : ""}`} href="/settings">Timing and email</Link>
        </nav>
        <div className="camps">
          <h4>Campaign uploads</h4>
          {batches.length === 0 && <p className="muted" style={{ fontSize: 13, padding: "0 10px", color: "var(--sidebar-ink-2)" }}>None yet.</p>}
          {batches.map((b) => {
            const mine = invs.filter((i) => i.batch_id === b.id);
            const total = mine.length || 1;
            const groups = ["CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE", "LIVE"].map((k) => [k, mine.filter((i) => (i.outcome ?? "LIVE") === k).length] as const);
            const name = mine[0]?.campaign ?? b.filename;
            return (
              <Link key={b.id} href={`/campaigns/${b.id}`} className={`camp ${path === `/campaigns/${b.id}` ? "active" : ""}`}>
                <div className="t"><span>{name}</span><span className="num" style={{ color: "var(--sidebar-ink-2)", fontSize: 12 }}>{b.status === "rejected" ? "rejected" : `${mine.length}`}</span></div>
                <div className="m">{new Date(b.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{b.status === "complete" ? ", done" : b.status === "running" ? ", live" : ""}</div>
                {b.status !== "rejected" && <div className="bar">{groups.map(([k, n]) => n ? <i key={k} style={{ width: `${(n / total) * 100}%`, background: COLORS[k] }} /> : null)}</div>}
              </Link>
            );
          })}
        </div>
        <div className="foot">{email}<br /><button onClick={() => sb().auth.signOut()}>Sign out</button></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
