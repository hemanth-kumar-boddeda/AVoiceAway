"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SCENE_TITLES, type Scene } from "@/lib/scene";
import { defaultVisuals, VISUAL_LABEL, type VisualId } from "@/lib/visuals";

/**
 * The elder's phone surface. The layout (orb, captions, listening bars, Talk, emergency row) never moves. What changes with the
 * real conversation is the quiet tint and ONE small visual area that shows one or two illustrations for what was just talked about.
 * Illustrations are Microsoft Fluent Emoji 3D (MIT licence, see public/illustrations/ATTRIBUTION.md): generic pictures, never photos.
 */
type Lang = "te-IN" | "hi-IN" | "en-IN";
type Ctx = { lang: Lang; scene: Scene; visuals: VisualId[]; show: (scene: Scene, visuals?: VisualId[] | null) => void; setScene: (s: Scene) => void };
const SceneContext = createContext<Ctx>({ lang: "en-IN", scene: "welcome", visuals: [], show: () => {}, setScene: () => {} });
export const useScene = () => useContext(SceneContext);

const FILE: Record<Exclude<VisualId, "family">, string> = {
  woman: "woman", man: "man", girl: "girl", boy: "boy", child: "child", plant: "plant", music: "music", medicine: "medicine", food: "food", tea: "tea",
  home: "home", calendar: "calendar", privacy: "privacy", phone: "phone", heart: "heart",
};

function Picture({ id }: { id: VisualId }) {
  if (id === "family")
    return (
      <span className="vfam" aria-hidden="true">
        {(["woman", "man", "girl"] as const).map((f) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={f} src={`/illustrations/${f}.webp`} alt="" width={34} height={34} draggable={false} />
        ))}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/illustrations/${FILE[id]}.webp`} alt="" width={50} height={50} draggable={false} />;
}

/** The dedicated visual area: at most two illustrations, a restrained fade and rise in and out. It never takes clicks and is not read aloud. */
export function VisualStage({ visuals, lang, side }: { visuals: VisualId[]; lang: Lang; side: "left" | "right" }) {
  const [items, setItems] = useState(() => visuals.map((id) => ({ id, leaving: false })));
  useEffect(() => {
    setItems((cur) => [...cur.filter((c) => !visuals.includes(c.id)).map((c) => ({ id: c.id, leaving: true })), ...visuals.map((id) => ({ id, leaving: false }))]);
    const t = setTimeout(() => setItems((cur) => cur.filter((c) => !c.leaving)), 300);
    return () => clearTimeout(t);
  }, [visuals]);
  const at = lang === "te-IN" ? 0 : lang === "hi-IN" ? 1 : 2;
  return (
    <div className="vstage" data-side={side} aria-hidden="true" data-testid={side === "left" ? "visual-stage" : "visual-stage-2"} data-visuals={visuals.join(",")}>
      {items.map((c) => (
        <figure key={c.id} className="vtile" data-leaving={c.leaving} data-visual={c.id}>
          <Picture id={c.id} />
          <figcaption lang={lang.slice(0, 2)}>{VISUAL_LABEL[c.id][at]}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function SceneShell({ initial, lang = "en-IN", stage = false, children }: { initial: Scene; lang?: Lang; stage?: boolean; children: React.ReactNode }) {
  const [state, setState] = useState<{ scene: Scene; visuals: VisualId[] | null }>({ scene: initial, visuals: null });
  // Stable callbacks: the emergency poll depends on setScene and must not restart on every scene change.
  const show = useCallback((scene: Scene, v?: VisualId[] | null) => setState((cur) => (cur.scene === scene && !v && cur.visuals === null ? cur : { scene, visuals: v ?? null })), []);
  const setScene = useCallback((s: Scene) => show(s), [show]);
  const value = useMemo<Ctx>(() => ({ lang, scene: state.scene, visuals: state.visuals ?? defaultVisuals(state.scene), show, setScene }), [lang, state, show, setScene]);
  return (
    <SceneContext.Provider value={value}>
      <div className="app app-fixed" data-scene={state.scene} data-stage={stage ? "1" : undefined} data-testid="scene-shell">
                {children}
        <p className="sr-only" role="status" data-testid="scene-name">{SCENE_TITLES[state.scene]}</p>
      </div>
    </SceneContext.Provider>
  );
}
