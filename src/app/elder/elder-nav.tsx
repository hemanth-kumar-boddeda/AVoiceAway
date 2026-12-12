"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { words, type Lang } from "./i18n";
import { Icon } from "../ui/glyph";

/** Bottom navigation for the elder's phone screens: Talk, My Day, More. Three large targets, the current one marked. Sits under the
 * emergency row (which stays directly reachable) and above the device's bottom safe area. */
export function ElderNav({ lang }: { lang: Lang }) {
  const w = words(lang);
  const path = usePathname();
  const items = [
    { href: "/elder", id: "talk", label: w.talk, icon: "mic", on: path === "/elder" },
    { href: "/elder/day", id: "day", label: w.dayHeading, icon: "calendar", on: path === "/elder/day" },
    { href: "/elder/sharing", id: "family", label: w.navFamily, icon: "heart", on: path === "/elder/sharing" },
    { href: "/elder/more", id: "more", label: w.navMore, icon: "menu", on: path.startsWith("/elder/") && path !== "/elder/day" && path !== "/elder/sharing" },
  ] as const;
  return (
    <nav className="elder-nav" aria-label={w.navLabel} data-testid="elder-nav">
      {items.map((i) => (
        <Link key={i.id} href={i.href} className="elder-nav-item" aria-current={i.on ? "page" : undefined} data-testid={`nav-${i.id}`}>
          <Icon name={i.icon} size={24} />
          <span>{i.label}</span>
        </Link>
      ))}
    </nav>
  );
}
