/**
 * Original flat illustrations for the quiet moments (welcome, waiting for consent, no alerts). Drawn for this app, not taken from any
 * library. Colours come from --art-* tokens so the same drawing reads in day and night. Decorative only: aria-hidden, no text.
 */
const C = { stroke: "none" } as const;

export function ArtWelcome({ className = "art" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 170" aria-hidden="true" focusable="false" data-art="welcome">
      <ellipse cx="120" cy="156" rx="104" ry="9" fill="var(--art-floor)" />
      <rect x="128" y="16" width="86" height="76" rx="8" fill="var(--art-sky)" />
      <path className="art-sun" d="M128 92 L214 36 V92Z" fill="#fff7e8" />
      <path d="M128 60 L170 16 H186 L128 76Z M158 92 L214 36 V52 L174 92Z" fill="var(--art-sky2)" opacity=".7" />
      <path d="M171 16V92M128 54H214" stroke="var(--art-frame)" strokeWidth="4" />
      <rect x="128" y="16" width="86" height="76" rx="8" fill="none" stroke="var(--art-frame)" strokeWidth="4" />
      <path className="art-sway" d="M26 152 C16 118 24 94 44 88 C40 112 46 134 54 152Z" fill="var(--art-leaf)" />
      <path className="art-sway art-sway-b" d="M44 152 C44 120 58 100 78 98 C70 120 66 136 66 152Z" fill="var(--art-leaf2)" />
      <rect x="30" y="140" width="38" height="16" rx="4" fill="var(--art-pot)" />
      <rect x="70" y="96" width="72" height="58" rx="22" fill="var(--art-chair)" />
      <rect x="62" y="116" width="26" height="38" rx="12" fill="var(--art-chair2)" />
      <path d="M92 118 C112 112 138 120 156 138 L190 150 C194 152 192 158 186 158 H150 C132 158 112 150 100 140Z" fill="var(--art-cloth)" />
      <path d="M178 148 L204 150 C210 150 211 158 205 158 H184Z" fill="var(--art-ink)" />
      <rect x="86" y="82" width="22" height="42" rx="11" fill="var(--art-cloth2)" transform="rotate(-8 97 103)" />
      <circle cx="98" cy="70" r="13" fill="var(--art-skin)" />
      <path d="M84 70 C82 54 100 48 110 60 C104 58 98 60 96 68 C92 64 88 66 84 70Z" fill="var(--art-hair)" />
      <circle cx="121" cy="108" r="7" fill="var(--art-skin)" {...C} />
      <rect x="116" y="96" width="11" height="14" rx="3" fill="var(--art-cup)" />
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
  const home = (x: number, wall: string, figure: string, hair: string) => (
    <g transform={`translate(${x} 0)`}>
      <ellipse cx="50" cy="134" rx="54" ry="6" fill="var(--art-floor)" />
      <path d="M8 62 L50 24 L92 62Z" fill="var(--art-roof, #087cb5)" />
      <rect x="14" y="60" width="72" height="72" rx="6" fill={wall} />
      <rect x="30" y="76" width="40" height="34" rx="5" fill="var(--art-window, #fff7e8)" />
      <path d="M30 110 H70" stroke="var(--art-frame, #cfe4f2)" strokeWidth="3" />
      <circle cx="50" cy="90" r="7" fill="var(--art-skin)" />
      <path d="M43 89 C43 80 57 80 57 89 C54 85 46 85 43 89Z" fill={hair} />
      <path d="M38 110 C38 98 44 97 50 97 C56 97 62 98 62 110Z" fill={figure} />
      <rect x="42" y="112" width="16" height="20" rx="3" fill="var(--art-door, #e99276)" />
    </g>
  );
  return (
    <svg className={className} viewBox="0 0 360 150" aria-hidden="true" focusable="false" data-art="two-homes" data-connected={connected ? "1" : "0"}>
      {home(6, "var(--art-wall-a, #e3f2fc)", "var(--art-sari, #e99276)", "var(--art-grey, #b9c4cc)")}
      {home(254, "var(--art-wall-b, #fff7e8)", "var(--art-shirt, #087cb5)", "var(--art-hair, #2b2238)")}
      <path className="art-link" d="M104 84 C150 60 210 60 262 84" fill="none" strokeLinecap="round" />
      {connected && <circle cx="183" cy="66" r="5" fill="var(--art-link, #087cb5)" />}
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
