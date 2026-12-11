"use client";

import { useEffect } from "react";

/** Screen readers pick their voice from the page language: the elder's screens set <html lang> to the language they are written in,
 * not the site default "en" (finale U2). Restored when the elder screen is left. */
export function DocLang({ lang }: { lang: string }) {
  useEffect(() => {
    const html = document.documentElement;
    const before = html.lang;
    html.lang = lang;
    return () => {
      html.lang = before;
    };
  }, [lang]);
  return null;
}
