import { getMyDay } from "@/server/care/my-day";
import { loadElder, SubScreen } from "../shell";
import { MyDayPanel } from "../my-day";

export const dynamic = "force-dynamic";

export default async function DayPage() {
  const { user, lang, w } = await loadElder();
  const day = await getMyDay(user);
  return (
    <SubScreen lang={lang} title={w.dayHeading} back="/elder/more" backLabel={w.back}>
      <MyDayPanel day={day} lang={lang} />
    </SubScreen>
  );
}
