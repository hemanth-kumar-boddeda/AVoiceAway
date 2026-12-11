"use client";

import { useEffect } from "react";

/** Registers the tiny offline-help service worker (production only; it caches nothing private). */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
