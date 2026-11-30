"use client";
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

/**
 * One orchestrated entrance per page: counters count up, bars grow, rows settle in.
 * Markup is already in its final state, so nothing is lost without JS or with reduced motion.
 *   data-count="20500" data-fmt="inr|int|pct|x|k"  -> counts up to the value
 *   data-bar                                      -> grows from the left
 *   data-col                                      -> grows from the bottom
 *   data-rise                                     -> fades and lifts in, staggered
 */
export function useEntrance<T extends HTMLElement>(ready: boolean, key?: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (!ready || !ref.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-rise]", { y: 14, opacity: 0, duration: 0.55, ease: "power2.out", stagger: 0.035, clearProps: "all" });
      gsap.from("[data-bar]", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.9, ease: "power3.out", stagger: 0.05, delay: 0.15, clearProps: "transform" });
      gsap.from("[data-col]", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, ease: "power3.out", stagger: 0.05, delay: 0.15, clearProps: "transform" });
      gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
        const end = Number(el.dataset.count); const fmt = el.dataset.fmt ?? "int"; const final = el.textContent;
        if (!Number.isFinite(end)) return;
        const o = { v: 0 };
        gsap.to(o, { v: end, duration: 1.1, ease: "power2.out", delay: 0.1, onUpdate: () => { el.textContent = format(o.v, fmt); }, onComplete: () => { el.textContent = final; } });
      });
    }, ref);
    return () => ctx.revert();
  }, [ready, key]);
  return ref;
}

function format(v: number, fmt: string) {
  if (fmt === "inr") return "₹" + Math.round(v).toLocaleString("en-IN");
  if (fmt === "pct") return `${Math.round(v)}%`;
  if (fmt === "x") return `${v.toFixed(2)}×`;
  if (fmt === "signpct") return `${v >= 0 ? "+" : ""}${Math.round(v)}%`;
  return Math.round(v).toLocaleString("en-IN");
}
