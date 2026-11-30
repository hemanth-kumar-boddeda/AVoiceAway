"use client";

import { useEffect, useState } from "react";

/**
 * Name and age reveal for the three-panel demonstration only (?stage=1). It shows what the elder actually confirmed, read from the same
 * elder-session projection that feeds Care Intelligence; nothing is shown before the stored value exists. Letters rise in once per new value.
 */
export function Persona() {
  const [p, setP] = useState<{ name: string | null; age: number | null } | null>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("stage") !== "1") return;
    setOn(true);
    let stop = false;
    const tick = async () => {
      if (stop || document.visibilityState !== "visible") return;
      const res = await fetch("/api/experience/feed?after=2147483647", { cache: "no-store" }).catch(() => null);
      if (!res?.ok || stop) return;
      const { profile } = (await res.json()) as { profile: { name: string | null; age: number | null } };
      setP((cur) => (cur && cur.name === profile.name && cur.age === profile.age ? cur : { name: profile.name, age: profile.age }));
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  if (!on || !p?.name) return null;
  return (
    <div className="persona" data-testid="persona" aria-label={p.age != null ? `${p.name}, ${p.age} years` : p.name}>
      <span key={p.name} className="persona-name" aria-hidden="true">
        {Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(p.name), (g) => g.segment).map((ch, i) => (
          <span key={i} style={{ animationDelay: `${Math.min(i, 14) * 45}ms` }}>{ch === " " ? " " : ch}</span>
        ))}
      </span>
      {p.age != null && (
        <span key={`a${p.age}`} className="persona-age" aria-hidden="true"><b>{p.age}</b> years</span>
      )}
    </div>
  );
}
