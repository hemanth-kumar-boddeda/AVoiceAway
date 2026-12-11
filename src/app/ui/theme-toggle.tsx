"use client";

import { useEffect, useState } from "react";
import { applyTheme, storedTheme, type ThemePref } from "@/lib/theme";

/** System (default), Light or Dark, remembered on this device. Both themes are meant to be fully readable. */
export function ThemeToggle({ label = "Colours", dark = "Dark", light = "Light", system = "System" }: { label?: string; dark?: string; light?: string; system?: string }) {
  const [pref, setPref] = useState<ThemePref>("system");
  useEffect(() => {
    setPref(storedTheme());
    // With "System", a change of the phone's own setting is followed while the app is open.
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const follow = () => storedTheme() === "system" && applyTheme("system", false);
    mq?.addEventListener?.("change", follow);
    return () => mq?.removeEventListener?.("change", follow);
  }, []);
  function choose(t: ThemePref) {
    setPref(t);
    applyTheme(t);
  }
  return (
    <div role="group" aria-label={label} className="seg" data-testid="theme-toggle">
      <button type="button" aria-pressed={pref === "system"} onClick={() => choose("system")} data-testid="theme-system">{system}</button>
      <button type="button" aria-pressed={pref === "light"} onClick={() => choose("light")} data-testid="theme-light">{light}</button>
      <button type="button" aria-pressed={pref === "dark"} onClick={() => choose("dark")} data-testid="theme-dark">{dark}</button>
    </div>
  );
}
