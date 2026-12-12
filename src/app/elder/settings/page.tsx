import { proactiveEnabled } from "@/server/proactive/scheduler";
import { SignOutButton } from "../../ui/actions";
import { ThemeToggle } from "../../ui/theme-toggle";
import { AlertsPanel } from "../alerts-panel";
import { LangSwitch } from "../lang-switch";
import { loadElder, SubScreen } from "../shell";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, lang, w } = await loadElder();
  const proactiveOn = await proactiveEnabled(user.userId);
  return (
    <SubScreen lang={lang} title={w.settingsHeading} back="/elder/more" backLabel={w.back}>
      <section className="flex flex-col gap-2" aria-label={w.langLabel}>
        <h2 className="text-lg font-bold">{w.langLabel}</h2>
        <LangSwitch lang={lang} label={w.langLabel} />
      </section>
      <AlertsPanel proactiveOn={proactiveOn} lang={lang} part="settings" />
      <section className="flex flex-col gap-2" aria-label={w.themeLabel}>
        <h2 className="text-lg font-bold">{w.themeLabel}</h2>
        <ThemeToggle label={w.themeLabel} dark={w.themeDark} light={w.themeLight} system={w.themeSystem} />
      </section>
      <p className="muted text-sm">{w.barNote}</p>
      <SignOutButton lang={lang} />
    </SubScreen>
  );
}
