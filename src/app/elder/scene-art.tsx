"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { SCENE_TITLES, type Scene } from "@/lib/scene";

/**
 * The picture behind the elder's controls. The layout (orb, captions, listening bars, Talk, emergency row) never moves: only the
 * tint and the floating illustrated objects change, and only when the conversation really moves to another scene. All artwork is
 * original vector drawing in the Ivory Hearth palette.
 */
const C = { iv: "#FAF7F0", pl: "#291635", lv: "#BDA2EE", pe: "#F4C3A4", sa: "#C7DDC8", su: "#F4DF95", rd: "#B3261E", pk: "#E58B93", gr: "#6FA070", gd: "#4F8452", sk1: "#C98F6B", sk2: "#D9A27C", h1: "#2a1c22", h3: "#d8d4dc" };

type Kind = "face" | "leaf" | "heart" | "sparkle" | "pill" | "clock" | "note" | "cup" | "calendar" | "shield" | "sun" | "cloud" | "moon" | "plant" | "organizer" | "phone" | "blob" | "badge";
type Obj = { k: Kind; x: number; y: number; s?: number; r?: number; c?: string; c2?: string; d?: number; v?: number };

function Shape({ o }: { o: Obj }) {
  const c = o.c ?? C.lv;
  const c2 = o.c2 ?? C.pe;
  switch (o.k) {
    case "face":
      return (
        <g>
          <path d="M-34,50 q0,-34 34,-34 q34,0 34,34z" fill={o.v === 1 ? C.sa : o.v === 2 ? C.pe : C.lv} />
          <circle cx="0" cy="-4" r="24" fill={o.v === 2 ? C.sk2 : C.sk1} />
          <path d="M-26,-8 a26,24 0 0,1 52,0 q-26,-14 -52,0z" fill={o.v === 1 ? C.h3 : C.h1} />
          <circle cx="-8" cy="-2" r="2.2" fill={C.pl} />
          <circle cx="8" cy="-2" r="2.2" fill={C.pl} />
          <path d="M-7,10 q7,6 14,0" stroke={C.pl} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          {o.v === 1 && (
            <g fill="none" stroke={C.pl} strokeWidth="1.8">
              <circle cx="-9" cy="-2" r="6.5" />
              <circle cx="9" cy="-2" r="6.5" />
            </g>
          )}
          {o.v !== 1 && <circle cx="0" cy="-12" r="2" fill={C.rd} />}
        </g>
      );
    case "leaf":
      return <path d="M0,0 q26,-34 0,-68 q-26,34 0,68z" fill={c} />;
    case "heart":
      return <path d="M0,10 c-20,-17 -12,-31 0,-22 c12,-9 20,5 0,22z" fill={c} />;
    case "sparkle":
      return <path d="M0,-12 q1,11 12,12 q-11,1 -12,12 q-1,-11 -12,-12 q11,-1 12,-12z" fill={c} />;
    case "pill":
      return (
        <g>
          <rect x="-22" y="-10" width="22" height="20" rx="10" fill={c} />
          <rect x="0" y="-10" width="22" height="20" rx="10" fill={c2} stroke={C.pl} strokeWidth="2" />
        </g>
      );
    case "clock":
      return (
        <g>
          <circle r="34" fill={C.iv} stroke={C.pl} strokeWidth="4" />
          <path d="M0,0 v-20 M0,0 l14,7" stroke={C.pl} strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case "note":
      return (
        <g fill={c}>
          <ellipse cx="-8" cy="14" rx="11" ry="8" />
          <rect x="1" y="-28" width="4" height="42" />
          <path d="M5,-28 q22,6 14,26 q4,-14 -14,-16z" />
        </g>
      );
    case "cup":
      return (
        <g>
          <path d="M-26,-8 h52 v14 q0,22 -26,22 q-26,0 -26,-22z" fill={C.iv} stroke={C.pl} strokeWidth="3.5" />
          <path d="M26,-2 q18,0 10,14 q-4,6 -12,6" fill="none" stroke={C.pl} strokeWidth="3.5" />
          <path d="M-22,-4 h44 v5 h-44z" fill={C.su} />
        </g>
      );
    case "calendar":
      return (
        <g>
          <rect x="-34" y="-34" width="68" height="68" rx="12" fill={C.iv} stroke={C.pl} strokeWidth="3.5" />
          <rect x="-34" y="-34" width="68" height="20" rx="12" fill={c} />
          {[-20, -4, 12].flatMap((x) => [0, 14].map((y) => <circle key={`${x}${y}`} cx={x + 6} cy={y} r="3.4" fill={C.pl} opacity=".55" />))}
        </g>
      );
    case "shield":
      return (
        <g>
          <path d="M0,-44 l38,14 v34 q0,34 -38,54 q-38,-20 -38,-54 v-34z" fill={c} stroke={C.pl} strokeWidth="3.5" />
          <path d="M0,18 c-16,-14 -10,-26 0,-18 c10,-8 16,4 0,18z" fill={C.iv} transform="scale(1.5) translate(0,-2)" />
        </g>
      );
    case "sun":
      return (
        <g>
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x="-3" y="-58" width="6" height="16" rx="3" fill={C.su} transform={`rotate(${i * 36})`} />
          ))}
          <circle r="30" fill={C.su} />
        </g>
      );
    case "cloud":
      return <path d="M-36,16 q-18,0 -18,-16 q0,-16 18,-16 q4,-22 28,-18 q18,-16 34,2 q22,0 22,18 q0,30 -26,30z" fill="#fff" opacity=".9" />;
    case "moon":
      return <path d="M10,-26 a28,28 0 1,0 20,48 a24,24 0 1,1 -20,-48z" fill={C.su} />;
    case "plant":
      return (
        <g>
          <path d="M-26,18 h52 l-8,36 h-36z" fill={C.sk1} />
          <path transform="translate(0,18) rotate(-34)" d="M0,0 q18,-26 0,-52 q-18,26 0,52z" fill={C.gr} />
          <path transform="translate(0,18) rotate(28)" d="M0,0 q18,-26 0,-52 q-18,26 0,52z" fill="#8DBB8E" />
          <path transform="translate(0,18)" d="M0,0 q20,-30 0,-64 q-20,34 0,64z" fill={C.gd} />
        </g>
      );
    case "organizer":
      return (
        <g>
          <rect x="-96" y="-30" width="192" height="60" rx="16" fill={C.iv} stroke={C.pl} strokeWidth="3.5" />
          {"SMTWTFS".split("").map((d, i) => (
            <g key={i}>
              <rect x={-86 + i * 26} y="-22" width="22" height="44" rx="7" fill={[C.su, C.pe][i % 2]} />
              <text x={-75 + i * 26} y="-8" textAnchor="middle" fontSize="10" fontWeight="800" fill={C.pl} fontFamily="Instrument Sans, Arial">
                {d}
              </text>
            </g>
          ))}
        </g>
      );
    case "phone":
      return (
        <g>
          <rect x="-24" y="-40" width="48" height="80" rx="11" fill={C.iv} stroke={C.pl} strokeWidth="3.5" />
          <circle r="12" cy="-2" fill={c} />
          <path d="M-8,-2 l5,5 l11,-11" stroke={C.pl} strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      );
    case "badge":
      return (
        <g>
          <circle r="32" fill={C.iv} />
          <text y="9" textAnchor="middle" fontSize="26" fontWeight="800" fill={C.rd} fontFamily="Bricolage Grotesque, Arial Black">
            112
          </text>
        </g>
      );
    case "blob":
      return <path d="M0,-80 q70,-10 90,50 q20,70 -50,90 q-90,20 -110,-40 q-20,-80 70,-100z" fill={c} />;
  }
}

const ART: Record<Scene, Obj[]> = {
  welcome: [
    { k: "blob", x: 40, y: 120, s: 1.5, c: "#F1D9EA", d: 0 },
    { k: "blob", x: 360, y: 470, s: 1.7, c: "#F6E7B7", d: 1 },
    { k: "sparkle", x: 330, y: 96, s: 1.6, c: "#fff", d: 0.4 },
    { k: "sparkle", x: 54, y: 330, s: 1.1, c: C.su, d: 1.2 },
    { k: "heart", x: 338, y: 300, s: 1.5, c: C.pe, d: 0.8, r: 12 },
    { k: "face", x: 56, y: 470, s: 1.1, v: 0, d: 0.6 },
  ],
  name: [
    { k: "face", x: 62, y: 330, s: 1.5, v: 0, d: 0 },
    { k: "face", x: 330, y: 316, s: 1.5, v: 1, d: 0.7 },
    { k: "sparkle", x: 330, y: 120, s: 1.4, c: C.su, d: 0.3 },
    { k: "heart", x: 66, y: 150, s: 1.3, c: C.pk, d: 1, r: -10 },
    { k: "sparkle", x: 40, y: 450, s: 1, c: C.lv, d: 1.4 },
  ],
  age: [
    { k: "calendar", x: 64, y: 322, s: 1.6, c: C.pe, d: 0 },
    { k: "calendar", x: 330, y: 360, s: 1.2, c: C.lv, d: 0.9, r: 8 },
    { k: "sparkle", x: 330, y: 130, s: 1.5, c: "#fff", d: 0.2 },
    { k: "sparkle", x: 60, y: 160, s: 1.2, c: C.su, d: 1.1 },
    { k: "heart", x: 320, y: 470, s: 1.2, c: C.pk, d: 0.5, r: 10 },
  ],
  world: [
    { k: "plant", x: 62, y: 330, s: 1.5, d: 0 },
    { k: "note", x: 336, y: 300, s: 1.6, c: C.pl, d: 0.6, r: 8 },
    { k: "cup", x: 330, y: 440, s: 1.3, d: 1.2 },
    { k: "face", x: 66, y: 150, s: 0.9, v: 2, d: 0.3 },
    { k: "heart", x: 330, y: 140, s: 1.3, c: C.pk, d: 0.9 },
    { k: "leaf", x: 40, y: 470, s: 1, c: "#8DBB8E", d: 1.5, r: -25 },
  ],
  medicines: [
    { k: "organizer", x: 318, y: 215, s: 0.8, d: 0 },
    { k: "clock", x: 330, y: 330, s: 1.5, d: 0.8 },
    { k: "pill", x: 60, y: 330, s: 1.5, c: C.pe, c2: C.iv, d: 0.4, r: -24 },
    { k: "pill", x: 330, y: 450, s: 1.2, c: C.su, c2: C.iv, d: 1.2, r: 20 },
    { k: "sparkle", x: 54, y: 470, s: 1.2, c: "#fff", d: 0.6 },
  ],
  family: [
    { k: "face", x: 62, y: 300, s: 1.35, v: 0, d: 0 },
    { k: "face", x: 330, y: 280, s: 1.35, v: 2, d: 0.6 },
    { k: "face", x: 62, y: 190, s: 1, v: 1, d: 1.1 },
    { k: "heart", x: 130, y: 170, s: 1.5, c: C.pk, d: 0.3, r: -12 },
    { k: "heart", x: 330, y: 190, s: 1.3, c: C.pe, d: 0.9, r: 12 },
    { k: "sparkle", x: 60, y: 470, s: 1.1, c: "#fff", d: 0.5 },
  ],
  privacy: [
    { k: "shield", x: 62, y: 320, s: 1.35, c: C.lv, d: 0 },
    { k: "shield", x: 332, y: 440, s: 0.9, c: C.sa, d: 0.9 },
    { k: "heart", x: 330, y: 300, s: 1.5, c: C.pk, d: 0.4 },
    { k: "sparkle", x: 330, y: 120, s: 1.3, c: C.su, d: 1 },
    { k: "sparkle", x: 62, y: 150, s: 1.1, c: C.lv, d: 0.2 },
  ],
  companion: [
    { k: "sun", x: 195, y: 330, s: 3.2, d: 0 },
    { k: "face", x: 62, y: 190, s: 1, v: 2, d: 0.5 },
    { k: "heart", x: 330, y: 170, s: 1.6, c: C.pk, d: 0.2, r: 10 },
    { k: "note", x: 52, y: 450, s: 1.2, c: C.lv, d: 1, r: -8 },
    { k: "plant", x: 338, y: 440, s: 0.9, d: 1.4 },
    { k: "sparkle", x: 330, y: 330, s: 1.4, c: "#fff", d: 0.7 },
  ],
  day: [
    { k: "sun", x: 330, y: 74, s: 1.5, d: 0 },
    { k: "calendar", x: 62, y: 316, s: 1.4, c: C.pe, d: 0.7 },
    { k: "clock", x: 332, y: 352, s: 1.3, d: 0.3 },
    { k: "pill", x: 330, y: 460, s: 1.2, c: C.lv, c2: C.iv, d: 1.2, r: -16 },
    { k: "cup", x: 62, y: 460, s: 1, d: 1.6 },
  ],
  listening: [
    { k: "cloud", x: 90, y: 90, s: 1.1, d: 0 },
    { k: "moon", x: 330, y: 100, s: 1.2, d: 0.8 },
    { k: "heart", x: 330, y: 260, s: 1.4, c: C.pk, d: 0.4 },
    { k: "sparkle", x: 58, y: 320, s: 1.2, c: "#fff", d: 1 },
    { k: "sparkle", x: 334, y: 340, s: 1.2, c: C.lv, d: 0.2 },
    { k: "cup", x: 62, y: 450, s: 0.9, d: 1.3 },
  ],
  help: [
    { k: "badge", x: 330, y: 94, s: 1.2, d: 0 },
    { k: "heart", x: 62, y: 330, s: 1.3, c: C.pk, d: 0.6 },
    { k: "sparkle", x: 330, y: 340, s: 1.1, c: C.rd, d: 1 },
  ],
  connected: [
    { k: "phone", x: 62, y: 330, s: 1.5, c: C.lv, d: 0 },
    { k: "phone", x: 330, y: 330, s: 1.5, c: C.pe, d: 0.7 },
    { k: "heart", x: 196, y: 120, s: 1.8, c: C.pk, d: 0.3 },
    { k: "sparkle", x: 330, y: 150, s: 1.2, c: "#fff", d: 1 },
    { k: "plant", x: 56, y: 450, s: 0.9, d: 1.4 },
    { k: "leaf", x: 340, y: 470, s: 1, c: "#8DBB8E", d: 0.5, r: 20 },
  ],
};

export function SceneArt({ scene }: { scene: Scene }) {
  return (
    <svg className="scene-art" viewBox="0 0 390 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false" data-testid="scene-art" data-scene={scene}>
      <g key={scene} className="scene-fade">
        {ART[scene].map((o, i) => (
          <g key={i} transform={`translate(${o.x} ${o.y}) rotate(${o.r ?? 0}) scale(${o.s ?? 1})`}>
            <g className="float" style={{ animationDelay: `${(o.d ?? 0) * -1.6}s` }}>
              <Shape o={o} />
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
}

type Ctx = { scene: Scene; setScene: (s: Scene) => void };
const SceneContext = createContext<Ctx>({ scene: "welcome", setScene: () => {} });
export const useScene = () => useContext(SceneContext);

/** The elder's phone surface. It owns the current scene (set by real events) and draws the tint and artwork behind the controls. */
export function SceneShell({ initial, children }: { initial: Scene; children: React.ReactNode }) {
  const [scene, setScene] = useState<Scene>(initial);
  const value = useMemo(() => ({ scene, setScene }), [scene]);
  return (
    <SceneContext.Provider value={value}>
      <div className="app app-fixed" data-scene={scene} data-testid="scene-shell">
        <SceneArt scene={scene} />
        {children}
        <p className="sr-only" role="status" data-testid="scene-name">{SCENE_TITLES[scene]}</p>
      </div>
    </SceneContext.Provider>
  );
}
