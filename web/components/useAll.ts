"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Batch, Creator, Invitation } from "@/lib/types";
import type { Data } from "@/lib/insights";

/** Everything across all campaigns, for Reports and Find creators. */
export function useAll() {
  const [d, setD] = useState<Data | null>(null);
  const load = useCallback(async () => {
    const c = sb();
    const [b, cr, iv, ms, sp] = await Promise.all([
      c.from("batches").select("*").order("created_at"),
      c.from("batch_creators").select("*"),
      c.from("invitations").select("*"),
      c.from("messages").select("invitation_id, direction, kind, created_at").in("kind", ["invite", "reply"]),
      c.from("suppressions").select("email"),
    ]);
    setD({ batches: (b.data ?? []) as Batch[], creators: (cr.data ?? []) as Creator[], invs: (iv.data ?? []) as Invitation[], msgs: (ms.data ?? []) as Data["msgs"], suppressed: new Set((sp.data ?? []).map((x: { email: string }) => x.email.toLowerCase())) });
  }, []);
  useEffect(() => {
    load();
    const ch = sb().channel("all-data").on("postgres_changes", { event: "*", schema: "public", table: "invitations" }, () => load()).subscribe();
    return () => { sb().removeChannel(ch); };
  }, [load]);
  return d;
}
