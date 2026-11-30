"use client";
import Link from "next/link";
import { IcUpload } from "./Icons";

export function Topbar({ trail, children }: { trail: string[]; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      <div className="crumbs">
        {trail.map((t, i) => (i === trail.length - 1 ? <b key={i}>{t}</b> : <span key={i}>{t} /</span>))}
      </div>
      <div className="grow" />
      {children}
      <Link className="btn primary" href="/upload"><IcUpload />New campaign</Link>
    </header>
  );
}
