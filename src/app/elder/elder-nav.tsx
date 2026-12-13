"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { words, type Lang } from "./i18n";
import { Icon } from "../ui/glyph";

/**
 * The elder's bottom dock: Home, Care, Family and SOS. Home is the talk screen, Care is My Day, Family is the sharing screen. Memory,
 * settings, reminders, voice and language stay one tap away behind the profile button in the header (/elder/more). SOS is not a
 * link: it opens the same two-step "alert my family" confirmation the emergency row has always used, so nothing is sent by one tap.
 */
export function ElderNav({ lang, onSos, sosRef, sosOpen }: { lang: Lang; onSos: () => void; sosRef?: React.Ref<HTMLButtonElement>; sosOpen?: boolean }) {
  const w = words(lang);
  const path = usePathname();
  const items = [
    { href: "/elder", id: "talk", label: w.navHome, icon: "home", on: path === "/elder" },
    { href: "/elder/day", id: "day", label: w.navCare, icon: "heart", on: path === "/elder/day" },
    { href: "/elder/sharing", id: "family", label: w.navFamily, icon: "users", on: path === "/elder/sharing" },
  ] as const;
  return (
    <nav className="elder-nav" aria-label={w.navLabel} data-testid="elder-nav">
      {items.map((i) => (
        <Link key={i.id} href={i.href} className="elder-nav-item" aria-current={i.on ? "page" : undefined} data-testid={`nav-${i.id}`}>
          <Icon name={i.icon} size={26} />
          <span>{i.label}</span>
        </Link>
      ))}
      <button ref={sosRef} type="button" className="elder-nav-item elder-nav-sos" onClick={onSos} aria-haspopup="dialog" aria-expanded={sosOpen ? true : false} data-testid="sos">
        <Icon name="siren" size={26} />
        <span>{w.navSos}</span>
      </button>
    </nav>
  );
}
