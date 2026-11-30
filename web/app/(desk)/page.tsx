"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useBatches } from "@/components/useDesk";

export default function Home() {
  const { batches } = useBatches();
  const r = useRouter();
  useEffect(() => { const b = batches.find((x) => x.status !== "rejected"); if (b) r.replace(`/campaigns/${b.id}`); }, [batches, r]);
  return (
    <div className="panel empty">
      <h2>No campaigns yet</h2>
      <p className="muted" style={{ maxWidth: "46ch", margin: "0 auto 18px" }}>Upload the creator list for a campaign. Every creator gets their invite straight away, and you hear back once everyone is accounted for.</p>
      <Link className="btn primary" href="/upload">Upload a creator list</Link>
    </div>
  );
}
