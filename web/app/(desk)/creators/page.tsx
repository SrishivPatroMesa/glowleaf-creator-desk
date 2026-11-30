"use client";
import { useEffect, useMemo, useState } from "react";
import { sb } from "@/lib/supabase";
import { Topbar } from "@/components/Topbar";
import { Avatar } from "@/components/Avatar";
import { IcSearch } from "@/components/Icons";
import { inr, statusLabel } from "@/lib/format";
import type { Creator, Invitation } from "@/lib/types";

interface Row { key: string; name: string; email: string; niche: string; standard: number; max: number; invites: number; confirmed: number; avgDeal: number | null; last: string | null; optedOut: boolean }

export default function Creators() {
  const [data, setData] = useState<{ cr: Creator[]; inv: Invitation[]; sup: string[] } | null>(null);
  const [q, setQ] = useState(""); const [niche, setNiche] = useState("ALL"); const [sort, setSort] = useState("name");
  useEffect(() => {
    Promise.all([sb().from("batch_creators").select("*"), sb().from("invitations").select("*").order("created_at"), sb().from("suppressions").select("email")])
      .then(([a, b, c]) => setData({ cr: (a.data ?? []) as Creator[], inv: (b.data ?? []) as Invitation[], sup: (c.data ?? []).map((x: { email: string }) => x.email) }));
  }, []);
  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const m = new Map<string, Row>();
    for (const c of data.cr) {
      const k = c.email.toLowerCase();
      const mine = data.inv.filter((i) => i.batch_id === c.batch_id && i.creator_id === c.creator_id);
      const r = m.get(k) ?? { key: k, name: c.name, email: c.email, niche: c.niche, standard: c.standard_fee, max: c.max_fee, invites: 0, confirmed: 0, avgDeal: null, last: null, optedOut: data.sup.includes(k) };
      const deals: number[] = [];
      for (const i of mine) { r.invites++; if (i.outcome === "CONFIRMED") { r.confirmed++; deals.push(i.agreed_fee ?? 0); } r.last = i.outcome ?? "LIVE"; }
      if (deals.length) r.avgDeal = Math.round(((r.avgDeal ?? 0) * (r.confirmed - deals.length) + deals.reduce((a, b) => a + b, 0)) / r.confirmed);
      r.standard = c.standard_fee; r.max = c.max_fee;
      m.set(k, r);
    }
    return [...m.values()];
  }, [data]);
  const niches = [...new Set(rows.map((r) => r.niche).filter(Boolean))];
  const ql = q.trim().toLowerCase();
  const list = rows.filter((r) => (niche === "ALL" || r.niche === niche) && (!ql || [r.name, r.email, r.niche].some((v) => v.toLowerCase().includes(ql))))
    .sort((a, b) => sort === "fee" ? b.standard - a.standard : sort === "deals" ? b.confirmed - a.confirmed : a.name.localeCompare(b.name));

  return (
    <>
      <Topbar trail={["Creators"]} />
      <div className="content">
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
          <div><h1 style={{ fontSize: 26 }}>Creators</h1><p className="muted" style={{ margin: "4px 0 0" }}>Everyone you have invited, with their rates and track record across campaigns.</p></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <label className="search"><IcSearch /><span className="sr">Search creators</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, niche" /></label>
            <select className="select" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Niche"><option value="ALL">All niches</option>{niches.map((n) => <option key={n}>{n}</option>)}</select>
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="name">Sort: name</option><option value="fee">Sort: standard fee</option><option value="deals">Sort: deals closed</option></select>
          </div>
        </div>
        {!data && <p className="muted">Loading creators…</p>}
        {data && !list.length && <div className="card empty"><h2>No creators yet</h2><p className="muted">Upload a campaign list and every creator on it appears here.</p></div>}
        <div className="cgrid">
          {list.map((r) => (
            <article key={r.key} className="card ccard">
              <div className="top"><Avatar name={r.name} size={48} status={r.optedOut ? "DECLINED" : r.last ?? undefined} /><div style={{ minWidth: 0 }}><b>{r.name}</b><span className="em">{r.email}</span></div></div>
              <div className="chips"><span className="tag">{r.niche}</span>{r.optedOut ? <span className="tag warn">Do not email</span> : r.last && <span className={`badge s-${r.last}`}>{statusLabel[r.last]}</span>}</div>
              <div className="row3">
                <div><span>Standard</span><b className="num">{inr(r.standard)}</b></div>
                <div><span>Max</span><b className="num">{inr(r.max)}</b></div>
                <div><span>Deals</span><b className="num">{r.confirmed}/{r.invites}</b></div>
              </div>
              <div className="muted" style={{ fontSize: 12.5 }}>{r.avgDeal != null ? <>Average deal <b style={{ color: "var(--ok)" }}>{inr(r.avgDeal)}</b>, {Math.round(((r.avgDeal - r.standard) / r.standard) * 100)}% vs standard</> : "No deals yet"}</div>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
