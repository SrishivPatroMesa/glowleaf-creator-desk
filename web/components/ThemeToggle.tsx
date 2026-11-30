"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";
const Sun = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>;
const Moon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>;

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light"); }, []);
  const pick = (t: Theme) => {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("glowleaf-theme-v2", t); } catch {}
  };
  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      <button className={theme === "light" ? "on" : ""} aria-pressed={theme === "light"} onClick={() => pick("light")}><Sun />Light</button>
      <button className={theme === "dark" ? "on" : ""} aria-pressed={theme === "dark"} onClick={() => pick("dark")}><Moon />Dark</button>
    </div>
  );
}
