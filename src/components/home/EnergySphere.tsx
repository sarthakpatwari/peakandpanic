"use client";

import { useEffect, useRef } from "react";
import { VS, FS } from "./energy-shaders";
import styles from "./EnergySphere.module.css";

const STILL = 9;
const HAZE_SIZE = 24;
const HAZE_FRACTION = 5;
const DUST_SIZE = 1.25;

export default function EnergySphere() {
  const ref = useRef<HTMLCanvasElement>(null);
  const initialized = useRef(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || initialized.current) return;
    initialized.current = true;
    const orb = canvas.parentElement!;
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" });
    if (!gl) {
      orb.dataset.unavailable = "true";
      return () => { initialized.current = false; };
    }
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let uniforms: Record<string, WebGLUniformLocation | null> = {};
    let count = 0, raf = 0, t0 = 0, tPaused = 0;
    let visible = false, lost = false, disposed = false;
    const mobile = () => Math.min(innerWidth, innerHeight) < 700;
    function stop() {
      if (raf) { tPaused += (performance.now() - t0) / 1000; cancelAnimationFrame(raf); raf = 0; }
    }
    function release() {
      if (buffer) gl!.deleteBuffer(buffer);
      if (program) gl!.deleteProgram(program);
      buffer = null; program = null;
    }
    function init() {
      const shaders: WebGLShader[] = [];
      try {
        program = gl!.createProgram();
        if (!program) throw new Error("program");
        for (const [type, source] of [[gl!.VERTEX_SHADER, VS], [gl!.FRAGMENT_SHADER, FS]] as const) {
          const shader = gl!.createShader(type);
          if (!shader) throw new Error("shader");
          shaders.push(shader); gl!.shaderSource(shader, source); gl!.compileShader(shader);
          if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) throw new Error("compile");
          gl!.attachShader(program, shader);
        }
        gl!.linkProgram(program);
        if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) throw new Error("link");
        gl!.useProgram(program);
        count = mobile() ? 42000 : 100000;
        const a = new Float32Array(count * 4);
        let s = 12345;
        function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
        function g() { return Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd()); }
        for (let i = 0; i < count; i++) {
          const x = g(), y = g(), z = g(), l = Math.hypot(x, y, z) || 1;
          a[i * 4] = x / l; a[i * 4 + 1] = y / l; a[i * 4 + 2] = z / l; a[i * 4 + 3] = rnd();
        }
        buffer = gl!.createBuffer();
        if (!buffer) throw new Error("buffer");
        gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer); gl!.bufferData(gl!.ARRAY_BUFFER, a, gl!.STATIC_DRAW);
        const attribute = gl!.getAttribLocation(program, "aSeed");
        gl!.enableVertexAttribArray(attribute); gl!.vertexAttribPointer(attribute, 4, gl!.FLOAT, false, 0, 0);
        uniforms = Object.fromEntries(["uT", "uScale", "uSize", "uPass"].map(n => [n, gl!.getUniformLocation(program!, n)]));
        gl!.enable(gl!.BLEND); gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA); gl!.clearColor(0, 0, 0, 0);
        delete orb.dataset.unavailable;
        return true;
      } catch {
        release(); orb.dataset.unavailable = "true";
        return false;
      } finally { shaders.forEach(shader => gl!.deleteShader(shader)); }
    }
    function draw(t: number) {
      if (!program || lost || disposed) return;
      gl!.clear(gl!.COLOR_BUFFER_BIT); gl!.uniform1f(uniforms.uT, t);
      gl!.uniform1f(uniforms.uPass, 1); gl!.uniform1f(uniforms.uSize, HAZE_SIZE);
      gl!.drawArrays(gl!.POINTS, 0, Math.floor(count / HAZE_FRACTION));
      gl!.uniform1f(uniforms.uPass, 0); gl!.uniform1f(uniforms.uSize, DUST_SIZE);
      gl!.drawArrays(gl!.POINTS, 0, count);
    }
    const animating = () => visible && !document.hidden && !mq.matches && !lost && !disposed && !!program;
    function frame(now: number) {
      if (!animating()) { stop(); return; }
      draw(tPaused + (now - t0) / 1000);
      raf = requestAnimationFrame(frame);
    }
    function sync() {
      stop();
      if (animating()) { t0 = performance.now(); raf = requestAnimationFrame(frame); }
      else if (visible && !document.hidden) draw(mq.matches ? STILL : tPaused);
    }
    function resize() {
      if (!program || lost || disposed) return;
      const w = Math.max(2, Math.round(canvas!.clientWidth * Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 2)));
      if (canvas!.width !== w) { canvas!.width = w; canvas!.height = w; }
      gl!.viewport(0, 0, w, w); gl!.uniform1f(uniforms.uScale, w / 520);
      if (!raf) draw(mq.matches ? STILL : tPaused);
    }
    function contextLost(event: Event) { event.preventDefault(); stop(); lost = true; orb.dataset.unavailable = "true"; }
    function contextRestored() {
      if (disposed) return;
      lost = false; release();
      if (init()) { resize(); sync(); }
    }
    canvas.addEventListener("webglcontextlost", contextLost);
    canvas.addEventListener("webglcontextrestored", contextRestored);
    document.addEventListener("visibilitychange", sync);
    mq.addEventListener("change", sync);
    const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync(); });
    const observer = new ResizeObserver(resize);
    if (init()) { resize(); intersection.observe(canvas); observer.observe(canvas); }
    return () => {
      disposed = true; stop(); intersection.disconnect(); observer.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost); canvas.removeEventListener("webglcontextrestored", contextRestored);
      document.removeEventListener("visibilitychange", sync); mq.removeEventListener("change", sync);
      release(); initialized.current = false;
      // Strict Mode immediately sets up the same canvas again. Release the
      // context only if that setup has not reclaimed it by the next microtask.
      queueMicrotask(() => { if (!initialized.current) gl.getExtension("WEBGL_lose_context")?.loseContext(); });
    };
  }, []);
  return <section className={styles.stage} aria-label="Energy sphere"><div className={styles.orb}><canvas ref={ref} role="img" aria-label="Glacier glass energy sphere" /></div></section>;
}
