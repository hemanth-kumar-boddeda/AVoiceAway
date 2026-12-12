/**
 * Original flat illustrations for the quiet moments (welcome, waiting for consent, no alerts). Drawn for this app, not taken from any
 * library. Colours come from --art-* tokens so the same drawing reads in day and night. Decorative only: aria-hidden, no text.
 */
const C = { stroke: "none" } as const;

/** A face with eyes, brows and a smile so no figure is anonymous. `r` is the head radius; features scale with it. */
function Face({ cx, cy, r, skin = "var(--art-skin)", hair = "var(--art-hair)", bun = false, bindi = false, glasses = false, short = false, mustache = false }: { cx: number; cy: number; r: number; skin?: string; hair?: string; bun?: boolean; bindi?: boolean; glasses?: boolean; short?: boolean; mustache?: boolean }) {
  const e = r * 0.36, ey = cy - r * 0.04, k = r / 24;
  return (
    <g>
      {bun && <circle cx={cx} cy={cy - r * 1.02} r={r * 0.42} fill={hair} />}
      <rect x={cx - r * 0.3} y={cy + r * 0.7} width={r * 0.6} height={r * 0.7} rx={r * 0.2} fill={skin} />
      <ellipse cx={cx - r * 0.97} cy={cy + r * 0.1} rx={r * 0.13} ry={r * 0.2} fill={skin} /><ellipse cx={cx + r * 0.97} cy={cy + r * 0.1} rx={r * 0.13} ry={r * 0.2} fill={skin} />
      <circle cx={cx} cy={cy} r={r} fill={skin} />
      <path d={short ? `M${cx - r} ${cy - r * 0.1} C${cx - r * 1.05} ${cy - r * 1.05} ${cx + r * 1.05} ${cy - r * 1.05} ${cx + r} ${cy - r * 0.1} C${cx + r * 0.7} ${cy - r * 0.55} ${cx - r * 0.7} ${cy - r * 0.55} ${cx - r} ${cy - r * 0.1}Z` : `M${cx - r * 1.02} ${cy + r * 0.05} C${cx - r * 1.15} ${cy - r * 1.1} ${cx + r * 1.15} ${cy - r * 1.1} ${cx + r * 1.02} ${cy + r * 0.05} C${cx + r * 0.8} ${cy - r * 0.45} ${cx + r * 0.2} ${cy - r * 0.62} ${cx - r * 0.15} ${cy - r * 0.62} C${cx - r * 0.55} ${cy - r * 0.55} ${cx - r * 0.85} ${cy - r * 0.35} ${cx - r * 1.02} ${cy + r * 0.05}Z`} fill={hair} />
      <ellipse cx={cx - e} cy={ey} rx={1.9 * k} ry={2.3 * k} fill="var(--art-ink)" /><ellipse cx={cx + e} cy={ey} rx={1.9 * k} ry={2.3 * k} fill="var(--art-ink)" />
      <path d={`M${cx - e - 3.5 * k} ${ey - 5.5 * k} q3.5 -2.4 7 0 M${cx + e - 3.5 * k} ${ey - 5.5 * k} q3.5 -2.4 7 0`} fill="none" stroke={hair} strokeWidth={1.3 * k} strokeLinecap="round" opacity=".8" />
      <path d={`M${cx - r * 0.3} ${cy + r * 0.42} q${r * 0.3} ${r * 0.28} ${r * 0.6} 0`} fill="none" stroke="#8a3b34" strokeWidth={1.7 * k} strokeLinecap="round" />
      <ellipse cx={cx - r * 0.55} cy={cy + r * 0.3} rx={r * 0.17} ry={r * 0.1} fill="#e8765e" opacity=".28" /><ellipse cx={cx + r * 0.55} cy={cy + r * 0.3} rx={r * 0.17} ry={r * 0.1} fill="#e8765e" opacity=".28" />
      {bindi && <circle cx={cx} cy={cy - r * 0.42} r={1.5 * k} fill="var(--art-heart)" />}
      {mustache && <path d={`M${cx - r * 0.34} ${cy + r * 0.36} q${r * 0.34} -${r * 0.16} ${r * 0.68} 0`} fill="none" stroke="var(--art-grey)" strokeWidth={2.4 * k} strokeLinecap="round" />}
      {glasses && <g fill="none" stroke="var(--art-ink)" strokeWidth={1.3 * k}><circle cx={cx - e} cy={ey} r={5.4 * k} /><circle cx={cx + e} cy={ey} r={5.4 * k} /><path d={`M${cx - e + 5.4 * k} ${ey}h${(2 * e - 10.8 * k)}`} /></g>}
    </g>
  );
}

export function ArtWelcome({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 320 230" aria-hidden="true" focusable="false" data-art="welcome">
      <ellipse cx="160" cy="214" rx="140" ry="9" fill="var(--art-floor)" />
      <circle cx="170" cy="104" r="96" fill="var(--art-glow, #fff3d6)" />
      <rect x="196" y="22" width="92" height="104" rx="46" fill="var(--art-sky)" />
      <path className="art-sun" d="M200 122 V86 L254 122Z" fill="#fff7e8" opacity=".75" />
      <circle cx="262" cy="52" r="11" fill="#f6b94a" />
      <path d="M242 22V126M196 76H288" stroke="var(--art-frame)" strokeWidth="4" />
      <rect x="196" y="22" width="92" height="104" rx="46" fill="none" stroke="var(--art-frame)" strokeWidth="4" />
      <path d="M186 18 C204 40 202 100 186 130 L176 130 C190 96 190 44 176 18Z" fill="var(--art-curtain, #f1a58f)" opacity=".9" />
      <g className="art-sway"><path d="M40 210 C26 174 34 146 58 138 C54 164 62 190 70 210Z" fill="var(--art-leaf)" /></g>
      <g className="art-sway art-sway-b"><path d="M58 210 C56 170 74 146 98 144 C88 168 84 190 84 210Z" fill="var(--art-leaf2)" /><path d="M48 210 C42 188 44 170 52 160" fill="none" stroke="#2f845f" strokeWidth="2" opacity=".5" /></g>
      <path d="M38 196 H86 L80 218 H44Z" fill="var(--art-pot)" /><rect x="36" y="192" width="52" height="8" rx="4" fill="#d27d5d" />
      <path d="M96 114 Q96 82 158 82 Q220 82 220 114 V204 H96Z" fill="#d9b27a" /><path d="M96 114 Q96 84 158 84 Q220 84 220 114" fill="none" stroke="#c19a62" strokeWidth="4" />
      <path d="M118 160 C118 142 134 134 158 134 C182 134 198 142 198 160 L204 206 H112Z" fill="var(--art-blouse, #2f8f8a)" />
      <path d="M112 206 C112 184 122 176 140 174 L204 180 L210 206Z" fill="var(--art-sari, #e99276)" />
      <path d="M132 138 C150 150 178 168 204 196 L190 206 C170 180 148 160 126 150Z" fill="var(--art-sari, #e99276)" /><path d="M132 138 C150 150 178 168 204 196" fill="none" stroke="#f6c453" strokeWidth="3" />
      <path d="M118 206 H206" stroke="#f6c453" strokeWidth="3" />
      <path d="M121 160 C112 176 126 192 152 186" fill="none" stroke="var(--art-skin)" strokeWidth="11" strokeLinecap="round" />
      <path d="M195 160 C204 174 190 192 170 186" fill="none" stroke="var(--art-skin)" strokeWidth="11" strokeLinecap="round" />
      <rect x="150" y="172" width="26" height="22" rx="5" fill="var(--art-cup)" /><path d="M176 177 q9 4 0 12" fill="none" stroke="var(--art-cup)" strokeWidth="3.4" /><rect x="150" y="172" width="26" height="5" rx="2" fill="#c98a52" />
      <g className="art-steam" fill="none" stroke="#9db4c3" strokeWidth="2.6" strokeLinecap="round" opacity=".7"><path d="M157 164 q-5 -7 0 -13 q5 -6 0 -12" /><path d="M168 164 q-5 -7 0 -13 q5 -6 0 -12" /></g>
      <Face cx={158} cy={104} r={25} hair="var(--art-grey)" bun bindi />
      <path d="M134 122 C142 134 160 138 176 130" fill="none" stroke="var(--art-sari, #e99276)" strokeWidth="9" strokeLinecap="round" opacity="0" />
      <rect x="236" y="164" width="56" height="8" rx="4" fill="var(--art-pot)" /><rect x="246" y="172" width="6" height="40" fill="var(--art-pot)" /><rect x="276" y="172" width="6" height="40" fill="var(--art-pot)" />
      <ellipse cx="264" cy="160" rx="13" ry="5" fill="#fff" opacity=".9" /><path d="M255 150 q9 -16 18 0" fill="none" stroke="var(--art-leaf)" strokeWidth="3" /><circle cx="264" cy="143" r="4" fill="var(--art-heart)" />
    </svg>
  );
}

/** A phone with a bell and rings that spread once: the shape of "your family has been alerted". */
export function ArtAlert({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 150" aria-hidden="true" focusable="false" data-art="alert">
      <ellipse cx="120" cy="138" rx="86" ry="8" fill="var(--art-floor)" />
      <g className="art-rings" fill="none" stroke="var(--art-ring)" strokeWidth="3">
        <circle cx="120" cy="70" r="46" />
        <circle cx="120" cy="70" r="57" opacity=".55" />
        <circle cx="120" cy="70" r="67" opacity=".28" />
      </g>
      <rect x="86" y="16" width="68" height="116" rx="14" fill="var(--art-ink)" />
      <rect x="92" y="26" width="56" height="96" rx="8" fill="var(--art-sky)" />
      <path d="M120 44 C108 44 104 54 104 64 V76 L98 84 H142 L136 76 V64 C136 54 132 44 120 44Z" fill="var(--art-cloth)" />
      <circle cx="120" cy="92" r="5" fill="var(--art-cloth2)" />
      <circle cx="136" cy="46" r="6" fill="var(--art-chair)" />
      <rect x="104" y="104" width="32" height="6" rx="3" fill="var(--art-sky2)" />
    </svg>
  );
}

/** Two people and a heart: family is on the other side of the screen. */
export function ArtFamily({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 150" aria-hidden="true" focusable="false" data-art="family">
      <ellipse cx="120" cy="138" rx="96" ry="8" fill="var(--art-floor)" />
      <circle cx="120" cy="70" r="56" fill="var(--art-sky)" />
      <path d="M60 134 C60 100 78 90 94 90 C110 90 128 100 128 134Z" fill="var(--art-cloth)" />
      <circle cx="94" cy="68" r="17" fill="var(--art-skin)" />
      <path d="M77 66 C74 46 104 42 112 60 C104 56 96 58 94 66 C88 62 82 62 77 66Z" fill="var(--art-hair)" />
      <path d="M114 134 C114 104 130 96 146 96 C162 96 180 106 180 134Z" fill="var(--art-chair)" />
      <circle cx="146" cy="76" r="15" fill="var(--art-skin)" />
      <path d="M131 76 C130 60 160 58 162 76 C156 70 144 70 131 76Z" fill="var(--art-hair)" />
      <path d="M120 44 C120 38 112 34 108 40 C104 46 114 54 120 58 C126 54 136 46 132 40 C128 34 120 38 120 44Z" fill="var(--art-heart)" />
    </svg>
  );
}

/** Older man with his morning tablet and a glass of water: medicine, from the family's own drawing grammar. */
export function ArtMedicine({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 150" aria-hidden="true" focusable="false" data-art="medicine">
      <ellipse cx="120" cy="138" rx="96" ry="8" fill="var(--art-floor)" />
      <circle cx="104" cy="72" r="58" fill="var(--art-sky)" />
      <path d="M54 136 C54 100 74 90 96 90 C118 90 138 100 138 136Z" fill="var(--art-cloth)" />
      <path d="M88 90 L96 108 L104 90Z" fill="var(--art-cup)" opacity=".85" />
      <circle cx="96" cy="68" r="18" fill="var(--art-skin)" />
      <path d="M78 66 C76 50 92 44 104 48 C112 50 116 58 114 66 C108 58 90 56 78 66Z" fill="var(--art-grey)" />
      <path d="M80 76 C84 92 108 92 112 76 C106 84 86 84 80 76Z" fill="var(--art-grey)" />
      <g fill="none" stroke="var(--art-ink)" strokeWidth="2"><circle cx="90" cy="68" r="5" /><circle cx="103" cy="68" r="5" /><path d="M95 68h3" /></g>
      <rect x="150" y="104" width="64" height="8" rx="4" fill="var(--art-pot)" />
      <rect x="158" y="112" width="6" height="26" fill="var(--art-pot)" /><rect x="200" y="112" width="6" height="26" fill="var(--art-pot)" />
      <path d="M170 76 H196 L193 104 H173Z" fill="var(--art-cup)" opacity=".9" /><path d="M171.5 88 H194.5 L193 104 H173Z" fill="var(--art-sky2)" />
      <rect x="124" y="96" width="34" height="14" rx="7" fill="var(--art-cup)" transform="rotate(-14 141 103)" />
      <circle cx="134" cy="102" r="3.6" fill="var(--art-heart)" transform="rotate(-14 141 103)" /><circle cx="148" cy="99" r="3.6" fill="var(--art-leaf2)" transform="rotate(-14 141 103)" />
      <circle cx="124" cy="112" r="7" fill="var(--art-skin)" />
    </svg>
  );
}

/** Mother and daughter, each with a screen, joined by a dotted line and a heart: "Miles apart. Still together." */
export function ArtConnect({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 260 150" aria-hidden="true" focusable="false" data-art="connect">
      <ellipse cx="130" cy="138" rx="112" ry="8" fill="var(--art-floor)" />
      <path d="M62 54 C96 6 164 6 198 54" fill="none" stroke="var(--art-ring)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
      <path d="M130 42 C130 36 122 32 118 38 C114 44 124 52 130 56 C136 52 146 44 142 38 C138 32 130 36 130 42Z" fill="var(--art-heart)" />
      <path d="M22 136 C22 104 38 94 56 94 C74 94 90 104 90 136Z" fill="var(--art-chair)" />
      <circle cx="56" cy="74" r="16" fill="var(--art-skin)" />
      <path d="M40 72 C38 54 70 52 72 72 C66 64 50 64 40 72Z" fill="var(--art-grey)" />
      <circle cx="56" cy="64" r="2.4" fill="var(--art-heart)" opacity="0" />
      <rect x="82" y="100" width="18" height="30" rx="4" fill="var(--art-ink)" /><rect x="84" y="103" width="14" height="22" rx="2" fill="var(--art-sky)" />
      <path d="M170 136 C170 106 186 96 204 96 C222 96 238 106 238 136Z" fill="var(--art-cloth)" />
      <circle cx="204" cy="76" r="15" fill="var(--art-skin)" />
      <path d="M188 78 C184 56 222 52 222 78 C218 68 198 66 188 78Z" fill="var(--art-hair)" /><path d="M219 76 C226 92 216 104 208 100Z" fill="var(--art-hair)" />
      <rect x="160" y="108" width="32" height="22" rx="3" fill="var(--art-ink)" /><rect x="163" y="111" width="26" height="15" rx="1.5" fill="var(--art-sky)" /><path d="M156 130 H196" stroke="var(--art-ink)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** A quiet "done": used only after something has really been saved. */
export function ArtDone({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 140" aria-hidden="true" focusable="false" data-art="done">
      <ellipse cx="100" cy="128" rx="76" ry="7" fill="var(--art-floor)" />
      <circle cx="100" cy="64" r="50" fill="var(--art-sky)" />
      <circle cx="100" cy="64" r="34" fill="var(--art-leaf2)" />
      <path d="M83 65 L95 77 L119 51" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40 120 C34 100 40 84 52 78 C52 94 54 108 58 120Z" fill="var(--art-leaf)" /><path d="M160 120 C166 100 160 84 148 78 C148 94 146 108 142 120Z" fill="var(--art-leaf)" />
    </svg>
  );
}

/** Two homes, one line between them. The line is dotted while waiting and solid only once sharing consent is real. */
export function ArtTwoHomes({ connected = false, className = "art-homes" }: { connected?: boolean; className?: string }) {
  const home = (x: number, wall: string, figure: string, hair: string, elder: boolean) => (
    <g transform={`translate(${x} 0)`}>
      <ellipse cx="50" cy="136" rx="56" ry="6" fill="var(--art-floor)" />
      <rect x="86" y="96" width="4" height="40" fill="var(--art-pot)" opacity="0" />
      <path d="M4 64 L50 22 L96 64Z" fill="var(--art-roof, #087cb5)" /><path d="M50 22 L96 64 H78Z" fill="#000" opacity=".08" />
      <rect x="12" y="62" width="76" height="72" rx="5" fill={wall} />
      <rect x="22" y="72" width="46" height="40" rx="22" fill="var(--art-window, #fff7e8)" />
      <path d="M22 98 Q45 86 68 98 V108 Q45 118 22 108Z" fill={figure} />
      <Face cx={45} cy={90} r={10} hair={hair} bun={elder} short={!elder} bindi={elder} mustache={false} />
      <path d="M22 92 H68" stroke="var(--art-frame, #cfe4f2)" strokeWidth="0" />
      <rect x="22" y="72" width="46" height="40" rx="22" fill="none" stroke="var(--art-frame, #cfe4f2)" strokeWidth="3" />
      <rect x="60" y="106" width="20" height="28" rx="4" fill="var(--art-door, #e99276)" />
      <circle cx="75" cy="121" r="1.6" fill="#fff7e8" />
      <path d="M14 134 c-4 -10 0 -18 8 -22 c0 8 2 16 4 22Z" fill="var(--art-leaf)" />
    </g>
  );
  return (
    <svg className={className} viewBox="0 0 360 160" aria-hidden="true" focusable="false" data-art="two-homes" data-connected={connected ? "1" : "0"}>
      {home(4, "var(--art-wall-a, #e3f2fc)", "var(--art-sari, #e99276)", "var(--art-grey, #b9c4cc)", true)}
      {home(256, "var(--art-wall-b, #fff7e8)", "var(--art-shirt, #087cb5)", "var(--art-hair, #2b2238)", false)}
      <path className="art-link" d="M106 86 C150 54 212 54 262 86" fill="none" strokeLinecap="round" />
      <path className="art-heart" d="M184 56 c0 -5 -7 -8 -10 -3 c-3 5 5 11 10 15 c5 -4 13 -10 10 -15 c-3 -5 -10 -2 -10 3Z" fill="var(--art-heart)" opacity={connected ? 1 : 0.45} />
    </svg>
  );
}

/** A small sun by day and a moon at night, for the greeting. Decorative; the greeting text carries the meaning. `night` comes from the household clock. */
export function DayGlyph({ night = false }: { night?: boolean }) {
  return night ? (
    <svg className="day-glyph" viewBox="0 0 48 48" aria-hidden="true" focusable="false" data-glyph="moon">
      <path d="M31 6a18 18 0 1 0 11 27A15 15 0 0 1 31 6Z" fill="var(--glyph-moon, #90cff2)" />
      <circle cx="37" cy="12" r="1.6" fill="var(--glyph-moon, #90cff2)" opacity=".8" /><circle cx="42" cy="21" r="1.1" fill="var(--glyph-moon, #90cff2)" opacity=".6" />
    </svg>
  ) : (
    <svg className="day-glyph" viewBox="0 0 48 48" aria-hidden="true" focusable="false" data-glyph="sun">
      <g className="day-rays" stroke="var(--glyph-sun-ray, #e99276)" strokeWidth="3" strokeLinecap="round"><path d="M24 4v5M24 39v5M4 24h5M39 24h5M10 10l3.5 3.5M34.5 34.5 38 38M38 10l-3.5 3.5M13.5 34.5 10 38" /></g>
      <circle cx="24" cy="24" r="10" fill="var(--glyph-sun, #f6b94a)" />
    </svg>
  );
}
