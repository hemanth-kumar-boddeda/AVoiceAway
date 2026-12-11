/** Theme preference: "system" (the default) follows the device's light or dark setting; "light" and "dark" are chosen and remembered on this device. */
export type ThemePref = "system" | "light" | "dark";
export const THEME_KEY = "avoiceaway-theme";

export function storedTheme(): ThemePref {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(pref: ThemePref, remember = true) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const d = document.documentElement;
  d.dataset.theme = dark ? "dark" : "light";
  if (dark) delete d.dataset.elder;
  else d.dataset.elder = "day";
  if (!remember) return;
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* private mode: the choice just lasts for this visit */
  }
}
