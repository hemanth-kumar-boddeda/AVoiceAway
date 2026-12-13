"use client";

import { useEffect, useState } from "react";
import { Icon } from "../ui/glyph";

type Tab = { id: string; label: string; icon: "home" | "chat" | "pill" | "heart" | "siren" | "settings" };

/** Section id -> the view it opens. */
export const VIEW_OF: Record<string, string> = { "family-day": "today", "conversations-heading": "conversations", "meds-heading": "meds", "wellness-heading": "wellbeing", "alerts-heading": "alerts", "pair-heading": "settings", "sharing-heading": "settings" };

/** Caregiver navigation (this bar on a phone, the sidebar links on a wide screen): each destination is its own view, chosen by the address hash.
 * It sets data-view on the page; panes tagged data-pane are shown only in their own view (globals.css). A live alert is shown in every view. */
export function CaregiverTabs({ tabs }: { tabs: Tab[] }) {
  const [now, setNow] = useState<string | undefined>(tabs[0]?.id);
  useEffect(() => {
    const sync = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const view = VIEW_OF[id] ?? "today";
      const root = document.querySelector<HTMLElement>(".fam");
      if (root && root.dataset.view !== view) root.dataset.view = view;
      window.scrollTo({ top: 0 }); // the greeting and date stay in view whichever destination was chosen
      setNow(Object.keys(VIEW_OF).find((k) => VIEW_OF[k] === view));
      document.querySelectorAll(".fam-nav a").forEach((a) => a.toggleAttribute("aria-current", a.getAttribute("href") === `#${Object.keys(VIEW_OF).find((k) => VIEW_OF[k] === view)}`));
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return (
    <nav className="fam-tabs" aria-label="Sections" data-testid="caregiver-tabs">
      {tabs.map((t) => (
        <a key={t.id} href={`#${t.id}`} aria-current={now === t.id ? "location" : undefined} >
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}
