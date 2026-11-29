import { listMemories } from "@/server/care/memory";
import { getDb } from "@/server/db";
import { loadElder, SubScreen } from "../shell";
import { MemoryPanel } from "../memory-panel";

export const dynamic = "force-dynamic";

export default async function MemoryPage() {
  const { user, lang, w } = await loadElder();
  const memories = await listMemories(getDb(), user.userId);
  return (
    <SubScreen lang={lang} title={w.memHeading} back="/elder/more" backLabel={w.back}>
      <MemoryPanel items={memories} lang={lang} />
    </SubScreen>
  );
}
