import type { Creator, Invitation } from "@/lib/types";
import { inr, inrShort } from "@/lib/format";

/** Standard fee on the left, approved max at the right edge. Anything asked above max is shown as an arrow past the ceiling. */
export function FeeRail({ inv, cr }: { inv: Invitation; cr: Creator }) {
  const lo = cr.standard_fee * 0.85, hi = cr.max_fee;
  const at = (v: number) => ({ left: `calc((100% - 14px) * ${Math.max(0, Math.min(1, (v - lo) / (hi - lo)))})` });
  const ask = inv.last_asked_fee;
  const deal = inv.outcome === "CONFIRMED" ? inv.agreed_fee : null;
  const label = [
    `Standard ${inr(cr.standard_fee)}`, `approved max ${inr(cr.max_fee)}`,
    inv.offered_fee != null ? `on the table ${inr(inv.offered_fee)}` : "",
    ask != null ? `they asked ${inr(ask)}` : "", deal != null ? `agreed ${inr(deal)}` : "",
  ].filter(Boolean).join(", ");
  return (
    <div className="rail" role="img" aria-label={label} title={label}>
      <div className="track" />
      <div className="ceiling" />
      {ask != null && ask > cr.max_fee && <div className="over" />}
      {ask != null && ask <= cr.max_fee && <span className="mk ask" style={at(ask)} />}
      {!deal && inv.offered_fee != null && inv.outcome !== "NO_RESPONSE" && <span className="mk offer" style={at(inv.offered_fee)} />}
      {deal != null && <span className="mk deal" style={at(deal)} />}
      <span className="lab l num">{inrShort(cr.standard_fee)}</span>
      <span className="lab r num">max {inrShort(cr.max_fee)}</span>
    </div>
  );
}
