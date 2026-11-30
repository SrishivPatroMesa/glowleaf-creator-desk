"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useBatches } from "@/components/useDesk";
import { Topbar } from "@/components/Topbar";

export default function Home() {
  const { batches, loaded } = useBatches();
  const r = useRouter();
  const latest = batches.find((x) => x.status !== "rejected");
  useEffect(() => { if (latest) r.replace(`/campaigns/${latest.id}`); }, [latest, r]);

  // Until we know whether campaigns exist (and while redirecting to the latest one), show a calm loading state.
  if (!loaded || latest) {
    return (
      <>
        <Topbar trail={["Campaigns"]} />
        <div className="content">
          <div className="skel-hero" />
          <div className="skel-row">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skel-card" />)}</div>
          <p className="muted" style={{ marginTop: 16 }} role="status">Opening your latest campaign…</p>
        </div>
      </>
    );
  }
  return (
    <>
      <Topbar trail={["Campaigns"]} />
      <div className="content">
        <div className="card empty">
          <h2>No campaigns yet</h2>
          <p className="muted" style={{ maxWidth: "46ch", margin: "0 auto 18px" }}>Upload the creator list for a campaign. Every creator gets their invite straight away, and you hear back once everyone is accounted for.</p>
          <Link className="btn primary" href="/upload">Start a campaign</Link>
        </div>
      </div>
    </>
  );
}
