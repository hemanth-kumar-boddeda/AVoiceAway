"use client";

import { useEffect, useState } from "react";

/** Light or dark, remembered on this device. Both are meant to be fully readable. */
export function ThemeToggle({ label = "Colours", dark = "Dark", light = "Light" }: { label?: string; dark?: string; light?: string }) {
  const [theme, setTheme] = useState<"dark" | "light">("light");
  useEffect(() => {
    // The elder's screens are night indigo unless "Light" was chosen; the family screens are light unless "Dark" was chosen.
    const d = document.documentElement;
    setTheme(d.dataset.theme === "dark" || (document.querySelector(".elder-stage") && d.dataset.elder !== "day") ? "dark" : "light");
  }, []);
  function choose(t: "dark" | "light") {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    if (t === "light") document.documentElement.dataset.elder = "day";
    else delete document.documentElement.dataset.elder;
    try {
      localStorage.setItem("avoiceaway-theme", t);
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
