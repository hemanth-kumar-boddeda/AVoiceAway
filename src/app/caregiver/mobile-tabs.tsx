"use client";

import { useEffect, useState } from "react";
import { Icon } from "../ui/glyph";

type Tab = { id: string; label: string; icon: "sun" | "bell" | "pill" | "shield" | "device" };

/** Phone-only bottom navigation for the caregiver page (the desktop sidebar takes over from 1180 px). Each tab jumps to its section;
 * the section nearest the top of the screen is marked as current. */
export function CaregiverTabs({ tabs }: { tabs: Tab[] }) {
  const [now, setNow] = useState(tabs[0]?.id);
  useEffect(() => {
    const pick = () => {
      let best = tabs[0]?.id;
      let top = -Infinity; // sections are not in tab order on the page: the one that has most recently reached the upper part of the screen is current
      for (const t of tabs) {
        const y = document.getElementById(t.id)?.getBoundingClientRect().top;
        if (y !== undefined && y <= window.innerHeight * 0.4 && y > top) (best = t.id), (top = y);
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) best = tabs[tabs.length - 1]?.id;
      setNow(best);
    };
    pick();
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("resize", pick);
    return () => { window.removeEventListener("scroll", pick); window.removeEventListener("resize", pick); };
  }, [tabs]);
  return (
    <nav className="fam-tabs" aria-label="Sections" data-testid="caregiver-tabs">
      {tabs.map((t) => (
        <a key={t.id} href={`#${t.id}`} aria-current={now === t.id ? "location" : undefined} onClick={() => setNow(t.id)}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}
