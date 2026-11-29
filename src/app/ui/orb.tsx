"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { AudioLevels } from "@/lib/mic-session";

export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "error";

const VERT = `attribute vec2 p; varying vec2 v_uv; void main(){ v_uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;
// An iridescent pearl: thin-film colour that shifts with the viewing angle and a slow flowing noise. Energy and swirl
// come from the real state of the conversation (listening, thinking, speaking); nothing here is decoration on a timer.
const FRAG = `precision highp float;
varying vec2 v_uv;
uniform float u_time, u_energy, u_swirl, u_hue, u_rms, u_low, u_mid, u_high;
uniform vec3 u_tint;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec2 uv = v_uv*2.-1.;
  // The edge breathes with the real sound: loudness expands it, low/mid/high bands each bend it at their own pace.
  float ang0 = atan(uv.y, uv.x);
  float wob = (.035*sin(ang0*2.+u_time*.9) + .028*sin(ang0*3.-u_time*.7) + .02*sin(ang0*5.+u_time*1.3))*(.5+u_energy) + u_low*.10*sin(ang0*3.+u_time*1.7) + u_mid*.07*sin(ang0*5.-u_time*2.3) + u_high*.05*sin(ang0*8.+u_time*3.1);
  float R = .84*(1. + .025*sin(u_time*1.25) + u_rms*.12 + wob);
  float r = length(uv)/R;
  float glow = exp(-max(r-1.,0.)*4.2) * (.10 + .30*u_energy) * (1.-smoothstep(.8,.995,length(uv)));
  float t = u_time;
  vec3 col = vec3(0.);
  float alpha = 0.;
  if (r < 1.) {
    float z = sqrt(1.-r*r);
    vec3 n = vec3(uv/R, z);
    float ang = u_swirl*t*.55;
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 p = rot*n.xy*1.6;
    float w = fbm(p + vec2(t*.14, -t*.1) + fbm(p*1.3 - t*.12) * (.8 + 1.2*u_energy));
    w += sin((r - t*1.2)*14.) * u_rms * .08; // ripples travel outward only while there is sound
    float fres = pow(1.-z, 2.2);
    float phase = w*1.5 + fres*1.1 + u_hue;
    // Ivory Hearth palette: lavender, rose and apricot only, flowing into each other like the concept's pearl.
    float m = .5 + .5*sin(phase*6.28318);
    vec3 irid = mix(mix(vec3(.80,.74,.95), vec3(.89,.65,.85), smoothstep(0.,.5,m)), vec3(.95,.73,.55), smoothstep(.5,1.,m));
    vec3 pearl = mix(vec3(.71,.62,.90), irid, .55 + .3*fres + .2*u_energy);
    pearl = mix(pearl, pearl*u_tint, .6);
    vec3 L = normalize(vec3(-.4,.6,.7));
    float spec = pow(max(dot(reflect(-L,n), vec3(0.,0.,1.)), 0.), 40.);
    col = pearl*(.86+.22*z) + irid*fres*.25 + spec*.45;
    alpha = smoothstep(1., .975, r);
  }
  vec3 glowCol = vec3(.56,.46,.84);
  float ga = glow*.9*(1.-alpha);
  gl_FragColor = vec4(col*alpha + glowCol*ga, min(alpha + ga, 1.));
}`;

// Per state: how lively, how fast it swirls, a slow colour offset, and a gentle tint. The order never changes: idle is calm and pearl-white.
const LOOK: Record<OrbState, { energy: number; swirl: number; hue: number; tint: [number, number, number] }> = {
  idle: { energy: 0.18, swirl: 0.35, hue: 0.0, tint: [1, 1, 1] },
  error: { energy: 0.08, swirl: 0.15, hue: 0.9, tint: [1.04, 0.93, 0.92] },
  listening: { energy: 0.45, swirl: 0.8, hue: 0.12, tint: [1.06, 0.94, 0.9] },
  thinking: { energy: 0.7, swirl: 2.4, hue: 0.45, tint: [0.92, 0.95, 1.08] },
  speaking: { energy: 0.55, swirl: 1.1, hue: 0.7, tint: [0.96, 1.04, 0.97] },
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) throw new Error("no shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader failed");
  return s;
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl") || c.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}

/**
 * The living voice orb. `state` is the real state of the conversation; `levelRef` carries the microphone level (0 to 1) while listening.
 * Without WebGL, or if the graphics context is lost, a CSS orb takes over with the same states. With "reduce motion" on, nothing
 * animates: the orb is drawn once per state change. It is decoration for the eyes only (aria-hidden); the status text and the
 * button label always say what is happening.
 */
export function Orb({ state, levelRef, levelsRef }: { state: OrbState; levelRef?: MutableRefObject<number>; levelsRef?: MutableRefObject<AudioLevels> }) {
  const [renderer, setRenderer] = useState<"css" | "webgl">("css");
  const [reduced, setReduced] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<OrbState>(state);
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    if (webglAvailable()) setRenderer("webgl");
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    stateRef.current = state;
    redraw.current?.();
  }, [state]);

  // The CSS orb has no shader, so its size follows the same measured loudness through one custom property.
  useEffect(() => {
    if (renderer !== "css" || reduced || !root.current) return;
    const el = root.current;
    let raf = 0;
    const loop = () => {
      const s = stateRef.current;
      const rms = s === "listening" || s === "speaking" ? (levelsRef?.current.rms ?? levelRef?.current ?? 0) : 0;
      el.style.setProperty("--lvl", rms.toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [renderer, reduced, levelRef, levelsRef]);

  useEffect(() => {
    if (renderer !== "webgl" || !canvas.current) return;
    const el = canvas.current;
    const gl = el.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) return void setRenderer("css");
    let raf = 0;
    let dispose = () => {};
    try {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link failed");
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const u = (n: string) => gl.getUniformLocation(prog, n);
      const [uTime, uEnergy, uSwirl, uHue, uTint, uRms, uLow, uMid, uHigh] = [u("u_time"), u("u_energy"), u("u_swirl"), u("u_hue"), u("u_tint"), u("u_rms"), u("u_low"), u("u_mid"), u("u_high")];
      const size = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(64, Math.round(el.clientWidth * dpr));
        if (el.width !== w) {
          el.width = w;
          el.height = w;
        }
        gl.viewport(0, 0, el.width, el.height);
      };
      // Eased values, so a state change glides instead of jumping.
      const cur = { energy: LOOK.idle.energy, swirl: LOOK.idle.swirl, hue: LOOK.idle.hue, tint: [...LOOK.idle.tint] as number[], rms: 0, low: 0, mid: 0, high: 0 };
      let t = 0;
      let last = performance.now();
      const frame = (now: number, still = false) => {
        const dt = still ? 1 : Math.min((now - last) / 1000, 0.1);
        last = now;
        const look = LOOK[stateRef.current];
        const s = stateRef.current;
        // Only real, measured sound moves the orb: the microphone while listening, the reply audio while speaking.
        const live = s === "listening" || s === "speaking";
        const lv = live ? levelsRef?.current : undefined;
        const level = live ? (lv?.rms ?? levelRef?.current ?? 0) : 0;
        const k = still ? 1 : 1 - Math.exp(-dt * 5);
        cur.energy += (look.energy + level * 0.9 - cur.energy) * k;
        const fast = still ? 1 : 1 - Math.exp(-dt * 14);
        cur.rms += (level - cur.rms) * fast;
        cur.low += ((lv?.low ?? 0) - cur.low) * fast;
        cur.mid += ((lv?.mid ?? 0) - cur.mid) * fast;
        cur.high += ((lv?.high ?? 0) - cur.high) * fast;
        cur.swirl += (look.swirl - cur.swirl) * k;
        cur.hue += (look.hue - cur.hue) * k;
        cur.tint = cur.tint.map((v, i) => v + (look.tint[i] - v) * k);
        if (!still) t += dt;
        size();
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uTime, still ? 4.2 : t);
        gl.uniform1f(uEnergy, Math.max(0, cur.energy));
        gl.uniform1f(uSwirl, cur.swirl);
        gl.uniform1f(uHue, cur.hue);
        gl.uniform3f(uTint, cur.tint[0], cur.tint[1], cur.tint[2]);
        gl.uniform1f(uRms, cur.rms);
        gl.uniform1f(uLow, cur.low);
        gl.uniform1f(uMid, cur.mid);
        gl.uniform1f(uHigh, cur.high);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      const loop = (now: number) => {
        if (document.visibilityState === "visible") frame(now);
        raf = requestAnimationFrame(loop);
      };
      if (reduced) {
        frame(performance.now(), true);
        redraw.current = () => frame(performance.now(), true);
        const ro = new ResizeObserver(() => frame(performance.now(), true));
        ro.observe(el);
        dispose = () => ro.disconnect();
      } else {
        raf = requestAnimationFrame(loop);
      }
    } catch {
      setRenderer("css");
    }
    const lost = (e: Event) => (e.preventDefault(), setRenderer("css"));
    el.addEventListener("webglcontextlost", lost);
    return () => {
      cancelAnimationFrame(raf);
      dispose();
      redraw.current = null;
      el.removeEventListener("webglcontextlost", lost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [renderer, reduced, levelRef, levelsRef]);

  return (
    <div ref={root} className="orb" data-testid="orb" data-state={state} data-renderer={renderer} data-reduced-motion={reduced ? "true" : "false"} aria-hidden="true">
      {renderer === "webgl" ? <canvas ref={canvas} className="orb-canvas" data-testid="orb-canvas" /> : <div className="orb-fallback" data-testid="orb-fallback" />}
    </div>
  );
}
