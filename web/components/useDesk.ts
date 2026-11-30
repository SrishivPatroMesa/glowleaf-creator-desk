"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import type { Batch, Creator, Ev, Invitation, Message, Settings } from "@/lib/types";

export function useBatches() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [invs, setInvs] = useState<Pick<Invitation, "batch_id" | "outcome" | "campaign">[]>([]);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const [b, i] = await Promise.all([
      sb().from("batches").select("*").order("created_at", { ascending: false }).limit(50),
      sb().from("invitations").select("batch_id, outcome, campaign"),
    ]);
    setBatches((b.data ?? []) as Batch[]); setInvs((i.data ?? []) as any); setLoaded(true);
  }, []);
  useEffect(() => {
    load();
    const ch = sb().channel("batches-all")
      .on("postgres_changes", { event: "*", schema: "public", table: "batches" }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "invitations" }, load)
      .subscribe();
    return () => { sb().removeChannel(ch); };
  }, [load]);
  return { batches, invs, loaded, reload: load };
}

export function useCampaign(id: string) {
  const [state, setState] = useState<{ batch: Batch | null; creators: Creator[]; invs: Invitation[]; msgs: Message[]; events: Ev[]; settings: Settings | null; loaded: boolean }>(
    { batch: null, creators: [], invs: [], msgs: [], events: [], settings: null, loaded: false });
  const load = useCallback(async () => {
    const c = sb();
    const [b, cr, iv, ms, ev, st] = await Promise.all([
      c.from("batches").select("*").eq("id", id).maybeSingle(),
      c.from("batch_creators").select("*").eq("batch_id", id),
      c.from("invitations").select("*").eq("batch_id", id).order("invite_id"),
      c.from("messages").select("*").eq("batch_id", id).order("created_at"),
      c.from("events").select("*").eq("batch_id", id).order("created_at", { ascending: false }).limit(200),
      c.from("settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    setState({ batch: b.data as Batch, creators: (cr.data ?? []) as Creator[], invs: (iv.data ?? []) as Invitation[], msgs: (ms.data ?? []) as Message[], events: (ev.data ?? []) as Ev[], settings: st.data as Settings, loaded: true });
  }, [id]);
  useEffect(() => {
    load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(load, 250); };
    const ch = sb().channel(`campaign-${id}`);
    for (const table of ["invitations", "messages", "events", "batches"]) {
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter: table === "batches" ? `id=eq.${id}` : `batch_id=eq.${id}` }, soon);
    }
    ch.subscribe();
    const poll = setInterval(load, 30000); // safety net if realtime drops
    return () => { sb().removeChannel(ch); clearInterval(poll); if (t) clearTimeout(t); };
  }, [id, load]);
  return { ...state, reload: load };
}

export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
