"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBatches } from "@/components/useDesk";
import { ThemeToggle } from "@/components/ThemeToggle";
import { IcGrid, IcSliders, IcUpload, IcUsers, Logo } from "@/components/Icons";

const COLORS: Record<string, string> = { CONFIRMED: "#34D399", ESCALATED: "#FBBF24", DECLINED: "#FB7190", NO_RESPONSE: "#94A3B8", LIVE: "#60A5FA" };

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { batches, invs } = useBatches();
  const latest = batches.find((b) => b.status !== "rejected");
  const nav = [
    { href: latest ? `/campaigns/${latest.id}` : "/", label: "Campaigns", icon: <IcGrid />, on: path === "/" || path.startsWith("/campaigns") },
    { href: "/creators", label: "Creators", icon: <IcUsers />, on: path === "/creators" },
    { href: "/upload", label: "Upload list", icon: <IcUpload />, on: path === "/upload" },
    { href: "/settings", label: "Timing and email", icon: <IcSliders />, on: path === "/settings" },
  ];
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand"><Logo /><div><b>Creator Desk</b><small>Glowleaf Skincare</small></div></Link>
        <nav aria-label="Main">
          {nav.map((n) => <Link key={n.label} className={`navlink ${n.on ? "active" : ""}`} href={n.href}>{n.icon}{n.label}</Link>)}
        </nav>
        <div className="camps" style={{ flex: 1 }}>
          <h4>Recent campaigns</h4>
          {batches.length === 0 && <p style={{ fontSize: 13, padding: "0 10px", color: "#7F93C9" }}>None yet.</p>}
          {batches.map((b) => {
            const mine = invs.filter((i) => i.batch_id === b.id);
            const total = mine.length || 1;
            const groups = ["CONFIRMED", "ESCALATED", "LIVE", "DECLINED", "NO_RESPONSE"].map((k) => [k, mine.filter((i) => (i.outcome ?? "LIVE") === k).length] as const);
            const name = mine[0]?.campaign ?? b.filename;
            return (
              <Link key={b.id} href={`/campaigns/${b.id}`} className={`camp ${path === `/campaigns/${b.id}` ? "active" : ""}`}>
                <div className="t"><span>{name}</span><span className="num" style={{ color: "#8EA2D6", fontWeight: 500, fontSize: 12 }}>{b.status === "rejected" ? "rejected" : mine.length}</span></div>
                <div className="m">{new Date(b.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{b.status === "complete" ? ", closed" : b.status === "running" ? ", live" : ""}</div>
                {b.status !== "rejected" && <div className="bar">{groups.map(([k, n]) => n ? <i key={k} style={{ width: `${(n / total) * 100}%`, background: COLORS[k] }} /> : null)}</div>}
              </Link>
            );
          })}
        </div>
        <ThemeToggle />
        <div className="foot" style={{ marginTop: 0 }}><span className="dot" />Desk running, checks every minute</div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
