"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IcSearch, IcUpload } from "./Icons";

export function Topbar({ trail, children }: { trail: string[]; children?: React.ReactNode }) {
  const r = useRouter(); const [q, setQ] = useState("");
  return (
    <header className="topbar">
      <div className="crumbs">
        {trail.map((t, i) => (i === trail.length - 1 ? <b key={i}>{t}</b> : <span key={i}>{t} /</span>))}
      </div>
      <form className="search topsearch" role="search" onSubmit={(e) => { e.preventDefault(); r.push(`/creators${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}>
        <IcSearch /><span className="sr">Search creators</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search creators by name, @handle or city" />
      </form>
      <div className="grow" />
      {children}
      <Link className="btn primary" href="/upload"><IcUpload />New campaign</Link>
    </header>
  );
}
