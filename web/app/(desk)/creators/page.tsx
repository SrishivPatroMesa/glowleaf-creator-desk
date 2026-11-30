"use client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import { useAll } from "@/components/useAll";
import { useEntrance } from "@/components/Motion";
import { Topbar } from "@/components/Topbar";
import { Avatar } from "@/components/Avatar";
import { SampleBanner, downloadCsv } from "@/components/ReportBits";
import { IcCopy, IcDownload, IcGrid, IcSearch } from "@/components/Icons";
import { byCreator, compact, feeBand, joinRows, NEXT_HINT, SIZE_ORDER, type CreatorAgg, type Next } from "@/lib/insights";
import { inr, statusLabel } from "@/lib/format";

const NEXT_TONE: Record<Next, string> = { Rebook: "s-CONFIRMED", Keep: "s-LIVE", Renegotiate: "s-ESCALATED", "Review terms": "s-ESCALATED", "Try later": "s-NO_RESPONSE", "Don't contact": "s-DECLINED" };
type Sort = "fit" | "followers" | "er" | "fee" | "deals";
const IcList = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h0M4.5 12h0M4.5 18h0" /></svg>;
const IcInsta = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#F58529" /><stop offset=".5" stopColor="#DD2A7B" /><stop offset="1" stopColor="#515BD4" /></linearGradient></defs><rect x="2" y="2" width="20" height="20" rx="6" fill="url(#ig)" /><circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="17.3" cy="6.7" r="1.2" fill="#fff" /></svg>;

export default function Page() { return <Suspense><FindCreators /></Suspense>; }

function FindCreators() {
  const sp = useSearchParams();
  const d = useAll();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [city, setCity] = useState("ALL"); const [size, setSize] = useState("ALL"); const [niche, setNiche] = useState("ALL"); const [band, setBand] = useState("ALL"); const [hist, setHist] = useState("ALL");
  const [view, setView] = useState<"list" | "gallery">("list");
  const [sort, setSort] = useState<Sort>("fit");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);

  const all = useMemo(() => (d ? byCreator(joinRows(d, "all"), d.suppressed) : []), [d]);
  const opts = (f: (c: CreatorAgg) => string | null) => [...new Set(all.map(f).filter(Boolean) as string[])].sort();
  const ql = q.trim().toLowerCase();
  const list = all.filter((c) =>
    (city === "ALL" || c.city === city) && (size === "ALL" || c.size === size) && (niche === "ALL" || c.niche === niche) && (band === "ALL" || feeBand(c.standard) === band) &&
    (hist === "ALL" || (hist === "booked" && c.deals > 0) || (hist === "never" && c.deals === 0 && !c.optedOut) || (hist === "dnc" && c.optedOut)) &&
    (!ql || [c.name, c.handle, c.email, c.city, c.niche].some((v) => v?.toLowerCase().includes(ql))),
  ).sort((a, b) => {
    if (sort === "followers") return (b.followers ?? -1) - (a.followers ?? -1);
    if (sort === "er") return (b.er ?? -1) - (a.er ?? -1);
    if (sort === "fee") return a.standard - b.standard;
    if (sort === "deals") return b.deals - a.deals;
    const score = (c: CreatorAgg) => (c.optedOut ? -9 : 0) + c.deals / Math.max(1, c.invites) * 2 + c.replyRate - Math.max(0, c.premium ?? 0) + (c.er ?? 0) / 10;
    return score(b) - score(a);
  });
  const ref = useEntrance<HTMLDivElement>(!!d, `${view}`);
  const pickable = list.filter((c) => !c.optedOut);
  const allOn = pickable.length > 0 && pickable.every((c) => sel.has(c.key));
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const chosen = all.filter((c) => sel.has(c.key));
  const flash = (s: string) => { setToast(s); setTimeout(() => setToast(null), 2000); };
  const clear = () => { setQ(""); setCity("ALL"); setSize("ALL"); setNiche("ALL"); setBand("ALL"); setHist("ALL"); };

  function roster() {
    const wb = XLSX.utils.book_new();
    const cr = chosen.map((c, i) => ({ creator_id: `C${String(i + 1).padStart(3, "0")}`, name: c.name, email: c.email, niche: c.niche, standard_fee: c.standard, max_fee: c.max, instagram_handle: c.handle ?? "", followers: c.followers ?? "", engagement_rate: c.er != null ? `${c.er}%` : "", avg_views: c.views ?? "", city: c.city ?? "" }));
    const inv = cr.map((c, i) => ({ invite_id: `INV-${String(i + 1).padStart(3, "0")}`, creator_id: c.creator_id, campaign: "", deliverables: "", post_deadline: "", manager_email: "" }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cr), "Creators");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(inv), "Invitations");
    XLSX.writeFile(wb, `Glowleaf_roster_${chosen.length}_creators.xlsx`);
    flash("Roster downloaded. Fill in the campaign columns, then upload it");
  }

  return (
    <>
      <Topbar trail={["Find creators"]} />
      <div className="content" ref={ref}>
        <SampleBanner show={all.some((c) => c.sample)} />
        <div className="pagehead" data-rise>
          <div><h1>Find creators</h1><p className="muted">Everyone you have worked with or invited, with audience numbers, rates and how each deal went.</p></div>
        </div>

        <section className="filters" data-rise>
          <div className="frow">
            <div className="fcell plat"><IcInsta /><span>Instagram</span></div>
            <label className="fcell"><span>City</span><select value={city} onChange={(e) => setCity(e.target.value)}><option value="ALL">Anywhere</option>{opts((c) => c.city).map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="fcell"><span>Creator size</span><select value={size} onChange={(e) => setSize(e.target.value)}><option value="ALL">Any</option>{SIZE_ORDER.filter((s) => all.some((c) => c.size === s)).map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="fcell"><span>Standard fee</span><select value={band} onChange={(e) => setBand(e.target.value)}><option value="ALL">Any</option>{opts((c) => feeBand(c.standard)).map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="fcell"><span>History with you</span><select value={hist} onChange={(e) => setHist(e.target.value)}><option value="ALL">Any</option><option value="booked">Booked before</option><option value="never">Never booked</option><option value="dnc">Do not email</option></select></label>
            <div className="fcell go"><button className="btn primary" onClick={() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" })}>Show {list.length} creators</button></div>
          </div>
          <div className="frow2">
            <select className="select big" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Niche"><option value="ALL">All niches</option>{opts((c) => c.niche).map((x) => <option key={x}>{x}</option>)}</select>
            <label className="search big"><IcSearch /><span className="sr">Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, @handle, email or city" /></label>
            <button className="btn big" onClick={clear}>Clear filters</button>
          </div>
        </section>

        <div className="viewbar" id="results" data-rise>
          <div className="views">
            <button className={view === "gallery" ? "on" : ""} onClick={() => setView("gallery")}><IcGrid />Gallery</button>
            <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}><IcList />List</button>
          </div>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="fit">Best track record first</option><option value="followers">Most followers</option><option value="er">Highest engagement</option><option value="fee">Lowest standard fee</option><option value="deals">Most deals</option>
          </select>
          <div style={{ flex: 1 }} />
          <span className="muted num">{list.length} of {all.length} creators</span>
        </div>

        <div className="selbar" data-rise>
          <label className="cb"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(pickable.map((c) => c.key)))} /><span>{sel.size} of {pickable.length} selected</span></label>
          <div style={{ flex: 1 }} />
          <button className="btn" disabled={!sel.size} onClick={async () => { await navigator.clipboard.writeText(chosen.map((c) => c.email).join(", ")); flash(`${chosen.length} emails copied`); }}><IcCopy />Copy emails</button>
          <button className="btn primary" disabled={!sel.size} onClick={roster}><IcDownload />Download as roster</button>
          <button className="btn" onClick={() => downloadCsv("creators.csv", ["name", "handle", "email", "niche", "city", "followers", "engagement_rate", "avg_views", "standard_fee", "max_fee", "deals", "invites", "next_time"], list.map((c) => [c.name, c.handle, c.email, c.niche, c.city, c.followers, c.er, c.views, c.standard, c.max, c.deals, c.invites, c.next]))}><IcDownload />CSV</button>
        </div>

        {!d && <p className="muted">Loading creators…</p>}
        {d && !list.length && <div className="card empty"><h2>No creators match</h2><p className="muted">Loosen a filter or clear the search.</p><button className="btn" onClick={clear}>Clear filters</button></div>}

        {view === "list" && !!list.length && (
          <section className="card scroll-x">
            <table className="tbl disc">
              <thead><tr><th style={{ width: 36 }} /><th>Account</th><th className="r">Followers</th><th className="r">ER</th><th className="r">Avg views</th><th>Niche</th><th>City</th><th className="r">Standard</th><th className="r">Max</th><th className="r">Deals</th><th>Last result</th><th>Next time</th></tr></thead>
              <tbody>{list.map((c) => (
                <tr key={c.key} data-rise className={sel.has(c.key) ? "picked" : ""} onClick={() => !c.optedOut && toggle(c.key)}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${c.name}`} disabled={c.optedOut} checked={sel.has(c.key)} onChange={() => toggle(c.key)} /></td>
                  <td><div className="who"><Avatar name={c.name} size={40} /><div><span className="nm">{c.handle ? `@${c.handle}` : c.name}</span><span className="sub">{c.name}</span></div></div></td>
                  <td className="r num"><b>{compact(c.followers)}</b></td>
                  <td className="r num">{c.er != null ? `${c.er.toFixed(1)}%` : "–"}</td>
                  <td className="r num">{compact(c.views)}</td>
                  <td><span className="tag">{c.niche}</span></td>
                  <td className="muted">{c.city ?? "–"}</td>
                  <td className="r num">{inr(c.standard)}</td><td className="r num muted">{inr(c.max)}</td>
                  <td className="r num"><b>{c.deals}</b><span className="muted">/{c.invites}</span></td>
                  <td><span className={`badge s-${c.last}`}>{statusLabel[c.last]}</span></td>
                  <td><span className={`badge ${NEXT_TONE[c.next]}`} title={NEXT_HINT[c.next]}>{c.next}</span></td>
                </tr>))}</tbody>
            </table>
          </section>
        )}

        {view === "gallery" && !!list.length && (
          <div className="cgrid">
            {list.map((c) => (
              <article key={c.key} className={`card gcard ${sel.has(c.key) ? "picked" : ""}`} data-rise>
                <div className="gcover" />
                <div className="gtop">
                  <Avatar name={c.name} size={56} />
                  <input type="checkbox" aria-label={`Select ${c.name}`} disabled={c.optedOut} checked={sel.has(c.key)} onChange={() => toggle(c.key)} />
                </div>
                <div className="gname"><b>{c.handle ? `@${c.handle}` : c.name}</b><span>{c.name}{c.city ? `, ${c.city}` : ""}</span></div>
                <div className="chips"><span className="tag">{c.niche}</span><span className="tag grey">{c.size}</span></div>
                <div className="gstats">
                  <div><span>Followers</span><b className="num">{compact(c.followers)}</b></div>
                  <div><span>ER</span><b className="num">{c.er != null ? `${c.er.toFixed(1)}%` : "–"}</b></div>
                  <div><span>Avg views</span><b className="num">{compact(c.views)}</b></div>
                </div>
                <div className="gfee"><div><span>Standard</span><b className="num">{inr(c.standard)}</b></div><div><span>Approved max</span><b className="num">{inr(c.max)}</b></div><div><span>Deals</span><b className="num">{c.deals}/{c.invites}</b></div></div>
                <div className="gfoot"><span className={`badge ${NEXT_TONE[c.next]}`}>{c.next}</span><span className="muted" style={{ fontSize: 12 }}>{NEXT_HINT[c.next]}</span></div>
              </article>
            ))}
          </div>
        )}
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
