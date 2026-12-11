import Link from "next/link";
import { loadElder, SubScreen } from "../shell";

export const dynamic = "force-dynamic";

/** The menu: every secondary screen as one large, plain row. */
export default async function MorePage() {
  const { lang, w } = await loadElder();
  const rows = [
    { href: "/elder?form=1", id: "setup", label: w.editSetup, hint: w.editSetupHint },
    { href: "/elder/day", id: "day", label: w.dayHeading, hint: w.dayNote },
    { href: "/elder/memory", id: "memory", label: w.memHeading, hint: w.memHint },
    { href: "/elder/voice", id: "voice", label: w.compHeading, hint: w.voiceLegend },
    { href: "/elder/sharing", id: "sharing", label: w.sharingHeading, hint: w.canSee },
    { href: "/elder/settings", id: "settings", label: w.settingsHeading, hint: `${w.remindersHeading}, ${w.themeLabel}` },
  ];
  return (
    <SubScreen lang={lang} title={w.homeMore} backLabel={w.back}>
      <nav aria-label={w.homeMore}>
        {rows.map((r) => (
          <Link key={r.href} href={r.href} className="row-link" data-testid={`more-${r.id}`}>
            <span>
              {r.label}
              <small>{r.hint}</small>
            </span>
            <span aria-hidden>›</span>
          </Link>
        ))}
      </nav>
    </SubScreen>
  );
}
