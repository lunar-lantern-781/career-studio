/**
 * The horizon on the sign-in pages: layered hills and a sun that drift slowly and morph between screens.
 * Pure maths and one small engine over an SVG; no library. Colours are not here: the style paints the shapes from theme tokens.
 */

export type SceneName = "signin" | "signup" | "signup-sent" | "forgot" | "forgot-sent";

/** base: fraction of the height, amp: px at 220px tall, k: humps across, ph: phase offset. */
export type Layer = { base: number; amp: number; k: number; ph: number };
export type Scene = { sun: { x: number; y: number; r: number }; layers: Layer[]; front: Layer };

const L = (base: number, amp: number, k: number, ph: number): Layer => ({ base, amp, k, ph });

/** One scene per screen. The sun: mid-sky to sign in, higher to start anew, low behind the hills to forget, risen when a link is sent. */
export const SCENES: Record<SceneName, Scene> = {
  signin: { sun: { x: 0.74, y: 0.4, r: 34 }, layers: [L(0.5, 15, 0.85, 0.2), L(0.61, 12, 1.15, 1.9), L(0.72, 10, 0.95, 3.1), L(0.82, 8, 1.35, 4.4)], front: L(0.94, 6, 0.7, 0.8) },
  signup: { sun: { x: 0.66, y: 0.27, r: 40 }, layers: [L(0.47, 19, 1.05, 1.4), L(0.58, 11, 0.75, 3.0), L(0.69, 13, 1.25, 4.6), L(0.8, 7, 0.9, 5.9)], front: L(0.93, 7, 0.9, 2.2) },
  "signup-sent": { sun: { x: 0.68, y: 0.17, r: 44 }, layers: [L(0.55, 12, 0.9, 2.0), L(0.64, 9, 1.0, 3.6), L(0.74, 8, 1.1, 5.0), L(0.84, 6, 1.2, 6.2)], front: L(0.95, 5, 0.8, 2.8) },
  forgot: { sun: { x: 0.84, y: 0.62, r: 30 }, layers: [L(0.52, 11, 0.7, -0.6), L(0.63, 13, 1.25, 0.9), L(0.73, 9, 0.85, 2.2), L(0.83, 9, 1.1, 3.5)], front: L(0.94, 6, 0.6, -0.2) },
  "forgot-sent": { sun: { x: 0.8, y: 0.34, r: 32 }, layers: [L(0.52, 11, 0.7, -0.2), L(0.63, 13, 1.25, 1.3), L(0.73, 9, 0.85, 2.6), L(0.83, 9, 1.1, 3.9)], front: L(0.94, 6, 0.6, 0.2) },
};

/** Which screen's scene a page uses. The reset and confirm pages share the layout and borrow the nearest scene. */
export function sceneFor(pathname: string, sent: boolean): SceneName {
  if (pathname.startsWith("/signup") || pathname.startsWith("/complete-signup")) return sent ? "signup-sent" : "signup";
  if (pathname.startsWith("/forgot-password") || pathname.startsWith("/reset-password")) return sent ? "forgot-sent" : "forgot";
  if (pathname.startsWith("/verify-email")) return sent ? "forgot-sent" : "signin";
  return "signin";
}

/** Radians per second; the layers drift in turns, one hump passes in about a minute. */
const SPEED = [0.05, -0.08, 0.11, -0.14];
const FRONT_SPEED = 0.09;
export const MORPH_MS = 900;
/** While only drifting, a new picture every this many ms is enough: the layers move well under a pixel between two. */
const DRIFT_STEP_MS = 40;

/** CSS cubic-bezier(), solved for x. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  const Y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (t) => {
    let s = t;
    for (let i = 0; i < 6; i++) {
      const d = dX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= (X(s) - t) / d;
    }
    return Y(Math.min(1, Math.max(0, s)));
  };
}
/** The app's --ease. */
export const ease = bezier(0.3, 0.7, 0.2, 1);

const mixNum = (a: number, b: number, t: number) => (t >= 1 ? b : t <= 0 ? a : a + (b - a) * t);
const mixLayer = (a: Layer, b: Layer, t: number): Layer => ({ base: mixNum(a.base, b.base, t), amp: mixNum(a.amp, b.amp, t), k: mixNum(a.k, b.k, t), ph: mixNum(a.ph, b.ph, t) });
export function mixScene(a: Scene, b: Scene, t: number): Scene {
  return {
    sun: { x: mixNum(a.sun.x, b.sun.x, t), y: mixNum(a.sun.y, b.sun.y, t), r: mixNum(a.sun.r, b.sun.r, t) },
    layers: a.layers.map((l, i) => mixLayer(l, b.layers[i]!, t)),
    front: mixLayer(a.front, b.front, t),
  };
}

/** A smooth closed hill: a two-wave curve sampled at nine points, joined by Catmull-Rom turned into cubic Béziers. */
export function hill(W: number, H: number, layer: Layer, phase: number, scale: number, dy = 0): string {
  const N = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = -0.08 + (1.16 * i) / N;
    const a = layer.amp * scale;
    const y = layer.base * H + dy + a * Math.sin(layer.k * u * 6.283 + phase) + a * 0.38 * Math.sin(layer.k * 2.2 * u * 6.283 - phase * 0.6 + 1.3);
    pts.push([u * W, y]);
  }
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(pts[0]![0])},${f(pts[0]![1])}`;
  for (let i = 0; i < N; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(N, i + 2)]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0]!)},${f(c1[1]!)} ${f(c2[0]!)},${f(c2[1]!)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}

/** Every shape the engine writes to, found by data-hz inside the svg. */
function parts(svg: SVGSVGElement) {
  const q = (name: string) => svg.querySelector(`[data-hz="${name}"]`) as SVGElement;
  return { sun: q("sun"), layers: [q("l1"), q("l2"), q("l3"), q("l4")], front: q("front"), contours: [q("c1"), q("c2")] };
}

export type Horizon = { to: (scene: SceneName) => void; destroy: () => void };

/**
 * Draws the horizon into `svg` and keeps it alive. It drifts only while it is on screen, the tab is showing and the person has not asked for
 * less motion; a change of scene morphs over 900ms (or jumps, under reduced motion). Nothing runs while it is paused.
 */
export function createHorizon(svg: SVGSVGElement, first: SceneName): Horizon {
  const el = parts(svg);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let name = first;
  let cur: Scene = structuredClone(SCENES[first]);
  let from = cur;
  let to = cur;
  let t0 = 0;
  let morphing = false;
  let drift = 0;
  let last = 0;
  let lastDraw = 0;
  let raf = 0;
  let onScreen = true;
  let W = svg.clientWidth;
  let H = svg.clientHeight;

  const motionOn = () => !reduce.matches;
  const running = () => motionOn() && onScreen && !document.hidden;

  const draw = () => {
    if (!W || !H) return;
    const scale = H / 220;
    const wide = W > 760;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const sx = wide ? 0.5 + (cur.sun.x - 0.5) * 0.7 : cur.sun.x; // nearer the middle on a wide band
    el.sun.setAttribute("cx", (sx * W).toFixed(1));
    const r = cur.sun.r * scale;
    // A sun that has risen stays whole: it never goes above the top edge.
    el.sun.setAttribute("cy", Math.max(cur.sun.y * H, r + 6).toFixed(1));
    el.sun.setAttribute("r", r.toFixed(1));
    cur.layers.forEach((ly, i) => {
      const layer = wide ? { ...ly, k: ly.k * 1.6 } : ly;
      const ph = ly.ph + drift * SPEED[i]!;
      el.layers[i]!.setAttribute("d", `${hill(W, H, layer, ph, scale)}V${H}H${(-0.1 * W).toFixed(1)}Z`);
      if (i === 0) {
        // Two contour lines ride the far hill, like a survey map.
        el.contours[0]!.setAttribute("d", hill(W, H, layer, ph, scale, -9 * scale));
        el.contours[1]!.setAttribute("d", hill(W, H, layer, ph, scale, -18 * scale));
      }
    });
    const fr = wide ? { ...cur.front, k: cur.front.k * 1.6 } : cur.front;
    el.front.setAttribute("d", `${hill(W, H, fr, cur.front.ph + drift * FRONT_SPEED, scale)}V${H}H${(-0.1 * W).toFixed(1)}Z`);
    svg.dataset.ready = "true";
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(64, now - last) / 1000 : 0;
    last = now;
    if (motionOn()) drift += dt;
    if (morphing || now - lastDraw >= DRIFT_STEP_MS) {
      if (morphing) {
        const p = Math.min(1, (now - t0) / MORPH_MS);
        cur = mixScene(from, to, ease(p));
        if (p >= 1) morphing = false;
      }
      lastDraw = now;
      draw();
    }
    if (running()) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const kick = () => {
    if (!raf && running()) raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };

  const ro = new ResizeObserver(() => {
    W = svg.clientWidth;
    H = svg.clientHeight;
    draw();
  });
  ro.observe(svg);
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
    if (onScreen) kick();
    else stop();
  });
  io.observe(svg);
  const onVisibility = () => (document.hidden ? stop() : kick());
  const onMotion = () => {
    if (!motionOn()) {
      stop();
      if (morphing) {
        cur = structuredClone(to);
        morphing = false;
        draw();
      }
    } else kick();
  };
  document.addEventListener("visibilitychange", onVisibility);
  reduce.addEventListener("change", onMotion);
  draw();
  kick();

  return {
    to(scene) {
      if (scene === name) return;
      name = scene;
      const target = structuredClone(SCENES[scene]);
      if (!running()) {
        // Not moving (reduced motion, off screen, tab hidden): the picture is simply the new one.
        cur = target;
        to = target;
        morphing = false;
        draw();
        return;
      }
      from = structuredClone(cur);
      to = target;
      t0 = performance.now();
      morphing = true;
      kick();
    },
    destroy() {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", onMotion);
    },
  };
}
