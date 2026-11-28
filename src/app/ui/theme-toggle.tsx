"use client";

import { useEffect, useState } from "react";

/** Dark (default) or light, remembered on this device. Both are meant to be fully readable; light helps in bright sun. */
export function ThemeToggle({ label = "Colours", dark = "Dark", light = "Light" }: { label?: string; dark?: string; light?: string }) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), []);
  function choose(t: "dark" | "light") {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("saathi-theme", t);
    } catch {
      /* private mode: the choice just lasts for this visit */
    }
  }
  return (
    <div role="group" aria-label={label} className="seg" data-testid="theme-toggle">
      <button type="button" aria-pressed={theme === "dark"} onClick={() => choose("dark")} data-testid="theme-dark">{dark}</button>
      <button type="button" aria-pressed={theme === "light"} onClick={() => choose("light")} data-testid="theme-light">{light}</button>
    </div>
  );
}
