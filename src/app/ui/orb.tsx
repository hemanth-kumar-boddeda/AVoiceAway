"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { AudioLevels } from "@/lib/mic-session";

export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "error";

// A pearlescent liquid sphere. The surface is displaced by smooth 3D simplex noise whose amount comes from the real state of the
// conversation: it breathes at rest, gathers inward while thinking, and swells and ripples with the measured microphone or reply
// audio (loudness plus low/mid/high bands). Nothing here moves on a predetermined timer except the slow resting drift.
const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;} vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 perm(vec4 x){return mod289(((x*34.)+1.)*x);} vec4 tis(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
 vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
 vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;i=mod289(i);
 vec4 p=perm(perm(perm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
 float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
 vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
 vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
 vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
 vec4 nm=tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=nm.x;p1*=nm.y;p2*=nm.z;p3*=nm.w;
 vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
 return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}`;

const VERT = `${NOISE}
uniform float uTime, uEnergy, uRms, uLow, uMid, uHigh, uGather;
varying vec3 vN; varying vec3 vV; varying float vD; varying vec3 vP;
float disp(vec3 p){
  float f = mix(.95, 1.7, uGather);
  float a = snoise(p*f + vec3(0., uTime*.22, uTime*.16));
  float b = snoise(p*2.3 - vec3(uTime*.3, uTime*.12, 0.));
  float amp = .045 + .09*uEnergy + .16*uLow;
  return a*amp + b*(.015 + .06*uMid + .04*uHigh) + uRms*.07;
}
void main(){
  vec3 p = normalize(position);
  float e = .012;
  float d0 = disp(p);
  vec3 t1 = normalize(cross(p, vec3(0.,1.,.001))); vec3 t2 = cross(p, t1);
  float g1 = (disp(normalize(p+t1*e)) - d0)/e; float g2 = (disp(normalize(p+t2*e)) - d0)/e;
  vec3 n = normalize(p - (t1*g1 + t2*g2));
  float breathe = 1. + .022*sin(uTime*1.1);
  vec3 pos = p * (1. - .16*uGather) * breathe * (1. + d0);
  vD = d0; vP = p;
  vN = normalize(normalMatrix * n);
  vec4 mv = modelViewMatrix * vec4(pos, 1.);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
uniform float uTime, uHue, uEnergy;
uniform vec3 uTint;
varying vec3 vN; varying vec3 vV; varying float vD; varying vec3 vP;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(vV);
  float ndv = clamp(dot(n, v), 0., 1.);
  float fres = pow(1. - ndv, 2.4);
  vec3 lav = vec3(.52,.78,.94), peach = vec3(1.,.96,.86), pearl = vec3(.98,.97,.94), rose = vec3(.74,.70,.90); // ocean blue, cream, pearl, muted lavender
  // thin-film: hue slides with view angle, local displacement and slow time
  float film = .5 + .5*sin(6.28318*(ndv*.9 + vD*2.2 + uHue + uTime*.02));
  vec3 base = mix(lav, peach, smoothstep(.15,.9, vP.y*.5 + .5 + vD*1.6));
  vec3 irid = mix(mix(lav, rose, film), peach, smoothstep(.55,1.,film));
  vec3 col = mix(base, irid, .35 + .45*fres);
  col = mix(col, pearl, (1.-fres)*.22);
  // soft internal light: a warm core that brightens with energy, seen through the translucent shell
  float core = pow(ndv, 3.5) * (.28 + .30*uEnergy);
  col += vec3(1.,.96,.84)*core;
  vec3 L = normalize(vec3(-.45,.6,.65));
  float spec = pow(max(dot(reflect(-L, n), v), 0.), 55.);
  col += spec*.42;
  col *= uTint;
  float alpha = mix(.93, .74, fres); // frosted: mostly opaque in the middle, glassier at the rim
  gl_FragColor = vec4(col, alpha);
}`;

// Per state: how lively, how far it gathers inward, a slow colour offset, and a gentle tint.
const LOOK: Record<OrbState, { energy: number; gather: number; hue: number; tint: [number, number, number] }> = {
  idle: { energy: 0.14, gather: 0, hue: 0, tint: [1, 1, 1] },
  error: { energy: 0.06, gather: 0.1, hue: 0.9, tint: [1.04, 0.93, 0.92] },
  listening: { energy: 0.4, gather: 0, hue: 0.12, tint: [1.06, 0.98, 0.86] },
  thinking: { energy: 0.55, gather: 1, hue: 0.45, tint: [0.92, 0.94, 1.1] },
  speaking: { energy: 0.5, gather: 0, hue: 0.7, tint: [0.96, 1.04, 1.0] },
};

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The living voice orb. `state` is the real state of the conversation; `levelRef`/`levelsRef` carry the measured audio level (0 to 1)
 * while listening or while the reply plays. Without WebGL, or if the graphics context is lost or three.js fails to load, a CSS orb
 * takes over with the same states. With "reduce motion" on, nothing animates: the orb is drawn once per state change. It is
 * decoration for the eyes only (aria-hidden); the status text and the button label always say what is happening.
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
    let cancelled = false;
    let raf = 0;
    let dispose = () => {};
    const lost = (e: Event) => (e.preventDefault(), setRenderer("css"));
    (async () => {
      try {
        const THREE = await import("three"); // loaded only when the orb is on screen, so the first paint stays light
        if (cancelled) return;
        const r = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true, powerPreference: "low-power" });
        r.setClearColor(0x000000, 0);
        const scene = new THREE.Scene();
        const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
        cam.position.set(0, 0, 7.4);
        const geo = new THREE.IcosahedronGeometry(1, 24);
        const u = {
          uTime: { value: 0 }, uEnergy: { value: LOOK.idle.energy }, uRms: { value: 0 }, uLow: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 },
          uGather: { value: 0 }, uHue: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        };
        const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true });
        scene.add(new THREE.Mesh(geo, mat));
        let sized = 0;
        const size = () => {
          const w = Math.max(64, el.clientWidth);
          const key = w * (window.devicePixelRatio || 1);
          if (key === sized) return; // resizing reallocates the drawing buffer, so only when the size (or screen density) changed
          sized = key;
          r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // ponytail: 1.5x cap keeps the larger orb smooth on low-end GPUs; raise if edges look soft on 3x screens
          r.setSize(w, w, false);
        };
        const cur = { energy: LOOK.idle.energy, gather: 0, hue: 0, tint: [1, 1, 1], rms: 0, low: 0, mid: 0, high: 0 };
        let t = 0;
        let last = performance.now();
        const frame = (now: number, still = false) => {
          const dt = still ? 1 : Math.min((now - last) / 1000, 0.1);
          last = now;
          const s = stateRef.current;
          const look = LOOK[s];
          // Only real, measured sound moves the surface: the microphone while listening, the reply audio while speaking.
          const live = s === "listening" || s === "speaking";
          const lv = live ? levelsRef?.current : undefined;
          const level = live ? (lv?.rms ?? levelRef?.current ?? 0) : 0;
          const k = still ? 1 : 1 - Math.exp(-dt * 4);
          const fast = still ? 1 : 1 - Math.exp(-dt * 14);
          cur.energy += (look.energy + level * 0.9 - cur.energy) * k;
          cur.gather += (look.gather - cur.gather) * k;
          cur.hue += (look.hue - cur.hue) * k;
          cur.tint = cur.tint.map((v, i) => v + (look.tint[i] - v) * k);
          cur.rms += (level - cur.rms) * fast;
          cur.low += ((lv?.low ?? 0) - cur.low) * fast;
          cur.mid += ((lv?.mid ?? 0) - cur.mid) * fast;
          cur.high += ((lv?.high ?? 0) - cur.high) * fast;
          if (!still) t += dt;
          u.uTime.value = still ? 4.2 : t;
          u.uEnergy.value = Math.max(0, cur.energy);
          u.uGather.value = cur.gather;
          u.uHue.value = cur.hue;
          u.uRms.value = cur.rms;
          u.uLow.value = cur.low;
          u.uMid.value = cur.mid;
          u.uHigh.value = cur.high;
          u.uTint.value.set(cur.tint[0], cur.tint[1], cur.tint[2]);
          size();
          r.render(scene, cam);
        };
        el.addEventListener("webglcontextlost", lost);
        const loop = (now: number) => {
          if (document.visibilityState === "visible") frame(now);
          raf = requestAnimationFrame(loop);
        };
        let ro: ResizeObserver | null = null;
        if (reduced) {
          frame(performance.now(), true);
          redraw.current = () => frame(performance.now(), true);
          ro = new ResizeObserver(() => frame(performance.now(), true));
          ro.observe(el);
        } else {
          raf = requestAnimationFrame(loop);
        }
        dispose = () => {
          ro?.disconnect();
          geo.dispose();
          mat.dispose();
          r.dispose();
          r.forceContextLoss();
        };
      } catch {
        if (!cancelled) setRenderer("css");
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      dispose();
      redraw.current = null;
      el.removeEventListener("webglcontextlost", lost);
    };
  }, [renderer, reduced, levelRef, levelsRef]);

  return (
    <div ref={root} className="orb" data-testid="orb" data-state={state} data-renderer={renderer} data-reduced-motion={reduced ? "true" : "false"} aria-hidden="true">
      {renderer === "webgl" ? <canvas ref={canvas} className="orb-canvas" data-testid="orb-canvas" /> : <div className="orb-fallback" data-testid="orb-fallback" />}
    </div>
  );
}
