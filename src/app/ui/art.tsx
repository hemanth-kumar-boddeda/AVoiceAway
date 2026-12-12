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
      <path d="M128 60 L170 16 H186 L128 76Z M158 92 L214 36 V52 L174 92Z" fill="var(--art-sky2)" opacity=".7" />
      <path d="M171 16V92M128 54H214" stroke="var(--art-frame)" strokeWidth="4" />
      <rect x="128" y="16" width="86" height="76" rx="8" fill="none" stroke="var(--art-frame)" strokeWidth="4" />
      <path d="M26 152 C16 118 24 94 44 88 C40 112 46 134 54 152Z" fill="var(--art-leaf)" />
      <path d="M44 152 C44 120 58 100 78 98 C70 120 66 136 66 152Z" fill="var(--art-leaf2)" />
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
        <circle cx="120" cy="70" r="52" />
        <circle cx="120" cy="70" r="68" opacity=".55" />
        <circle cx="120" cy="70" r="84" opacity=".28" />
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
