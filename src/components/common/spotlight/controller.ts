import { drawBeam } from "./beam";
import { BEAM_W } from "./geometry";
import { clamp, lerp } from "./math";
import {
  BEAM_OPACITY,
  CAUSTIC_FOCUS,
  CAUSTIC_PULSE,
  COVER,
  COVER_SPAN,
  FLOOR_ALPHA,
  FLOOR_FOCUS,
  FLOOR_LEFT,
  FLOOR_PULSE,
  FLOOR_WIDTH,
  HOVER_LIT,
  RIM_OPACITY,
  RIM_OPACITY_GAIN,
  RIM_WIDTH,
  TILT_MAX,
} from "./motion";
import { CAUSTIC, FLOOR, TAB_DIM, TAB_INK, TAB_LIT, type RGB } from "./palette";
import { barLeft, createSpotlight, layout, select, step } from "./spotlight";

// Runs the tab bar on the rendered scene: waits for the font, measures the tabs, steps the state every animation
// frame and writes the frame to the DOM. Positions and sizes go out as unitless custom properties in design px (the
// CSS multiplies them by --u); opacity, colours, the beam's tilt and the canvas are written directly. Every write is
// skipped when the value hasn't changed. Returns a cleanup.

const REDUCED = "(prefers-reduced-motion: reduce)";
/** The face the tabs are set in; the bar is measured once it has loaded (or after FONT_WAIT ms without it). */
const FONT = '500 15px "Spotlight Inter"';
const FONT_WAIT = 3000;

function part<T extends Element>(root: Element, name: string): T {
  const el = root.querySelector<T>(`[data-part="${name}"]`);
  if (!el) throw new Error(`spotlight-tabs: missing [data-part="${name}"]`);
  return el;
}

function parts<T extends Element>(root: Element, name: string): T[] {
  return [...root.querySelectorAll<T>(`[data-part="${name}"]`)];
}

/** A colour between two, channels rounded. */
const blend = (a: RGB, b: RGB, u: number): RGB => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const rgb = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
/** The card's light at rest and at full (the beam's arrival pulse takes it from one to the other). */
const LIT_REST = 0.76;
const LIT_FULL = 1;

export function mountSpotlightTabs(scene: HTMLElement): () => void {
  const beam = part<HTMLCanvasElement>(scene, "beam");
  const floor = part<HTMLElement>(scene, "floor");
  const bar = scene;
  const rimlight = part<HTMLElement>(scene, "rimlight");
  const hover = part<HTMLElement>(scene, "hover");
  const active = part<HTMLElement>(scene, "active");
  const caustic = part<HTMLElement>(scene, "caustic");
  const tablist = scene;
  const logo = scene.querySelector<HTMLElement>(".nav__logo")!;
  const tabs = parts<HTMLElement>(scene, "tab");
  const targets = tabs.map(tab => tab.matches("a, button") ? tab : tab.querySelector<HTMLElement>("button")!);
  const g = beam.getContext("2d");
  if (!g) return () => {};

  const query = window.matchMedia(REDUCED);
  const s = createSpotlight();
  let raf = 0;
  let disposed = false;

  const last = new WeakMap<Element, Map<string, string>>();
  /** A style property or a custom property ('' removes it). */
  const css = (el: HTMLElement | SVGElement, prop: string, value: string | number) => {
    const v = String(value);
    let seen = last.get(el);
    if (!seen) last.set(el, (seen = new Map()));
    if (seen.get(prop) === v) return;
    seen.set(prop, v);
    if (v === "") el.style.removeProperty(prop);
    else el.style.setProperty(prop, v);
  };
  const attr = (el: Element, name: string, value: string) => {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  };

  // Native links remain in the Tab order; arrow keys move the light without navigating.
  const enter = (i: number) => () => {
    s.hov = i;
  };
  const leave = () => {
    s.hov = -1;
  };
  const click = (i: number) => () => {
    select(s, i);
  };
  const onTabKey = (e: KeyboardEvent) => {
    const n = tabs.length;
    const from = targets.indexOf(document.activeElement as HTMLElement);
    if (from < 0) return;
    const at = from;
    const to =
      e.key === "ArrowRight" ? (at + 1) % n
      : e.key === "ArrowLeft" ? (at + n - 1) % n
      : e.key === "Home" ? 0
      : e.key === "End" ? n - 1
      : -1;
    if (to < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    select(s, to);
    targets[to].focus();
  };
  const listeners = tabs.map((tab, i) => {
    const on = { enter: enter(i), click: click(i) };
    tab.addEventListener("pointerenter", on.enter);
    tab.addEventListener("pointerleave", leave);
    tab.addEventListener("click", on.click);
    targets[i].addEventListener("focus", on.enter);
    targets[i].addEventListener("blur", leave);
    return on;
  });
  tablist.addEventListener("keydown", onTabKey);


  let needsMeasure = true;
  const measure = () => {
    const rect = bar.getBoundingClientRect();
    const boxes = tabs.map(tab => tab.getBoundingClientRect());
    layout(s, boxes.map(box => box.left - rect.left - bar.clientLeft), boxes.map(box => box.width), bar.clientWidth);
    // Clip white glass before the chrome slot, including during stretched travel.
    css(scene, "--chrome-start", `${s.X[2]}px`);
    css(scene, "--nav-start", `${s.X[0]}px`);
    const logoBox = logo.getBoundingClientRect();
    css(scene, "--logo-start", `${logoBox.left - rect.left - bar.clientLeft}px`);
    css(scene, "--logo-end", `${logoBox.right - rect.left - bar.clientLeft}px`);
    // A viewport jump must not leave the old desktop coordinates outside a mobile capsule.
    s.start = null;
    s.last = null;
    s.FO = { x: 1, v: 0 };
    s.L.v = s.R.v = s.HL.v = s.HR.v = 0;
    s.SK = 0;
    needsMeasure = false;
  };
  const observer = new ResizeObserver(() => { needsMeasure = true; });
  observer.observe(bar);
  observer.observe(logo);
  tabs.forEach(tab => observer.observe(tab));
  const fontsChanged = () => { needsMeasure = true; };
  document.fonts?.addEventListener("loadingdone", fontsChanged);
  const frame = (now: number) => {
    if (needsMeasure) measure();
    const reduced = query.matches;
    const { w, fo } = step(s, now, reduced);
    const f = clamp(fo);

    // the pills
    css(active, "--x", s.L.x);
    css(active, "--w", w);
    css(hover, "--x", s.HL.x);
    css(hover, "--w", s.HR.x - s.HL.x);
    css(hover, "opacity", clamp(s.HO.x));

    // the beam, the pool of light under it, the light line on the rim and the light in the pill
    css(beam, "--x", s.BM - BEAM_W / 2);
    css(beam, "opacity", lerp(BEAM_OPACITY[0], BEAM_OPACITY[1], f));
    css(beam, "transform", `skewX(${clamp(s.SK, -TILT_MAX, TILT_MAX).toFixed(2)}deg)`);
    drawBeam(g, s.beamT, w, fo, s.pulse);
    css(floor, "--x", s.BM - w * FLOOR_LEFT);
    css(floor, "--w", w * FLOOR_WIDTH);
    css(
      floor,
      "background",
      `radial-gradient(closest-side,rgba(${FLOOR},${(FLOOR_ALPHA + FLOOR_FOCUS * f + FLOOR_PULSE * s.pulse).toFixed(3)}),transparent)`,
    );
    const rw = w * lerp(RIM_WIDTH[0], RIM_WIDTH[1], f);
    // the card's own light sits under the beam and rises to full with the arrival pulse
    css(bar, "--px", (s.BM - barLeft()).toFixed(2));
    css(bar, "--lit", lerp(LIT_REST, LIT_FULL, clamp(s.pulse)).toFixed(3));
    css(rimlight, "--x", s.BM - barLeft() - rw / 2);
    css(rimlight, "--w", rw);
    css(rimlight, "opacity", (RIM_OPACITY + RIM_OPACITY_GAIN * f).toFixed(3));
    css(
      caustic,
      "background",
      `radial-gradient(60% 90% at 50% 0%,rgba(${CAUSTIC},${(CAUSTIC_FOCUS * f + CAUSTIC_PULSE * s.pulse).toFixed(3)}),transparent 70%)`,
    );

    // labels and icons light up as the pill covers them
    tabs.forEach((tab, i) => {
      const c = s.X[i] + s.Wd[i] / 2,
        cov = clamp(1 - Math.abs(c - (s.L.x + w / 2)) / (s.Wd[i] * COVER_SPAN));
      const lit = s.lit[i];
      const k = Math.max(cov * COVER, lit),
        hk = s.hov === i && i !== s.act ? HOVER_LIT : 0,
        v = Math.max(k, hk);
      // how much of the tab the white pill is under: there the label and icon are ink
      const on = clamp((Math.min(s.L.x + w, s.X[i] + s.Wd[i]) - Math.max(s.L.x, s.X[i])) / s.Wd[i]);
      // The chrome button owns its colors and compositing entirely.
      if (i !== 2) css(tab, "color", rgb(blend(blend(TAB_DIM, TAB_LIT, v), TAB_INK, on)));
      attr(tab, "data-spotlight-active", String(i === s.act));
    });
    attr(scene, "data-ready", "");
    raf = requestAnimationFrame(frame);
  };

  let fontTimer: ReturnType<typeof setTimeout> | undefined;
  const fontReady = document.fonts
    ? Promise.race([document.fonts.load(FONT), new Promise((r) => { fontTimer = setTimeout(r, FONT_WAIT); })])
    : Promise.resolve();
  fontReady
    .catch(() => {})
    .then(() => {
      if (!disposed) raf = requestAnimationFrame(frame);
    });

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(fontTimer);
    observer.disconnect();
    document.fonts?.removeEventListener("loadingdone", fontsChanged);
    tabs.forEach((tab, i) => {
      tab.removeEventListener("pointerenter", listeners[i].enter);
      tab.removeEventListener("pointerleave", leave);
      tab.removeEventListener("click", listeners[i].click);
      targets[i].removeEventListener("focus", listeners[i].enter);
      targets[i].removeEventListener("blur", leave);
    });
    tablist.removeEventListener("keydown", onTabKey);

  };
}
