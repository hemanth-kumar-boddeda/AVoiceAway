import { getPersona } from "@/server/voice/persona";
import { CompanionChoices } from "../../ui/actions";
import { loadElder, SubScreen } from "../shell";

export const dynamic = "force-dynamic";

export default async function VoicePage() {
  const { user, lang, w } = await loadElder();
  const persona = await getPersona(user.userId);
  return (
    <SubScreen lang={lang} title={w.compHeading} back="/elder/more" backLabel={w.back}>
      <CompanionChoices voice={persona.voice} style={persona.style} address={persona.address} lang={lang} />
    </SubScreen>
  );
}
