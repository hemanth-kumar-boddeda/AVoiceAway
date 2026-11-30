"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { AudioLevels } from "@/lib/mic-session";
import type { OrbState } from "./orb";

// An alternative look for the same living voice: a bright core with rays. Dim and slow at rest; the rays reach and shake with the
// measured microphone or reply level; they spin and gather while thinking. Driven only by the real state and levels.
const RAYS = 28;

export function Spark({ state, levelRef, levelsRef }: { state: OrbState; levelRef?: MutableRefObject<number>; levelsRef?: MutableRefObject<AudioLevels> }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);
  stateRef.current = state;

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let smooth = 0;
    const draw = (t: number) => {
      const size = cv.clientWidth || 160;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== size * dpr) { cv.width = size * dpr; cv.height = size * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const s = stateRef.current;
      const live = s === "listening" || s === "speaking";
      const raw = live ? (levelsRef?.current.rms ?? levelRef?.current ?? 0) : 0;
      smooth += (raw - smooth) * 0.25;
      const lvl = Math.min(1, smooth * 2.2);
      const c = size / 2;
      const sec = t / 1000;
      const base = s === "idle" ? 0.16 + Math.sin(sec * 1.2) * 0.02 : s === "thinking" ? 0.2 : s === "error" ? 0.12 : 0.22;
      const spin = s === "thinking" ? sec * 2.4 : sec * 0.25;
      const core = size * (base + lvl * 0.1);
      ctx.globalCompositeOperation = "lighter";
      // halo
      const halo = ctx.createRadialGradient(c, c, 0, c, c, size * (0.38 + lvl * 0.12));
      halo.addColorStop(0, s === "error" ? "rgba(255,170,150,.95)" : "rgba(255,255,255,.95)");
      halo.addColorStop(0.25, "rgba(255,190,235,.55)");
      halo.addColorStop(0.6, "rgba(180,160,255,.18)");
      halo.addColorStop(1, "rgba(180,160,255,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);
      // rays
      for (let i = 0; i < RAYS; i++) {
        const a = (i / RAYS) * Math.PI * 2 + spin;
        const shake = reduced ? 0 : (Math.sin(sec * 31 + i * 7.3) * 0.5 + 0.5) * lvl;
        const len = core + size * (s === "thinking" ? 0.1 : 0.06 + (i % 3 === 0 ? 0.08 : 0.03) + lvl * (0.16 + (i % 4) * 0.03) + shake * 0.06);
        const w = size * (i % 3 === 0 ? 0.012 : 0.007);
        const g = ctx.createLinearGradient(c, c, c + Math.cos(a) * len, c + Math.sin(a) * len);
        g.addColorStop(0, "rgba(255,255,255,.9)");
        g.addColorStop(0.5, i % 2 ? "rgba(255,150,215,.6)" : "rgba(170,150,255,.6)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = w;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * core * 0.4, c + Math.sin(a) * core * 0.4);
        ctx.lineTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
        ctx.stroke();
      }
      // bright core
      const k = ctx.createRadialGradient(c, c, 0, c, c, core);
      k.addColorStop(0, "rgba(255,255,255,1)");
      k.addColorStop(0.55, "rgba(255,225,245,.9)");
      k.addColorStop(1, "rgba(255,190,235,0)");
      ctx.fillStyle = k;
      ctx.beginPath();
      ctx.arc(c, c, core, 0, Math.PI * 2);
      ctx.fill();
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [levelRef, levelsRef, state]);

  return (
    <div className="orb" data-testid="orb" data-state={state} data-renderer="spark" aria-hidden="true">
      <canvas ref={canvas} className="orb-canvas" data-testid="orb-canvas" />
    </div>
  );
}
