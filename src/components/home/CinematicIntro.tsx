"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useCinematicFrames } from "./useCinematicFrames";
import styles from "./CinematicIntro.module.css";

gsap.registerPlugin(ScrollTrigger);

const chapters = [
  {
    eyebrow: "Financial intelligence",
    title: <>See the signal.</>,
    body: "A clearer view of the forces moving markets, businesses and capital.",
  },
  {
    eyebrow: "Global context",
    title: <>Global forces. <span className={styles.gold}>Indian consequences.</span></>,
    body: "Rates, currencies, commodities and liquidity—connected to domestic markets.",
  },
  {
    eyebrow: "India intelligence",
    title: <>India, beyond the headline.</>,
    body: "Official releases and market signals, placed in useful context.",
  },
  {
    eyebrow: "Sector Pulse",
    title: <>Read the economy sector by sector.</>,
    body: "Banking, mobility, infrastructure, travel and the digital economy.",
  },
  {
    eyebrow: "Research discipline",
    title: <>Sources you can verify.</>,
    body: "Every observation keeps its period, provenance and validation context.",
  },
  {
    eyebrow: "Fundamental research",
    title: <>Evidence before <span className={styles.gold}>conviction.</span></>,
    body: "Analysis designed to separate a compelling narrative from a defensible case.",
  },
  {
    eyebrow: "Continue exploring",
    title: <>Explore the live intelligence.</>,
    body: "Markets, macro indicators and sector intelligence—updated from official sources.",
    resolve: true,
  },
];

export default function CinematicIntro() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const captionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const progressRef = useRef(0);
  const staticModeRef = useRef(false);
  const { draw, failed, ready } = useCinematicFrames("/cinematic/frames/manifest.json");

  useEffect(() => {
    if (!ready) return;
    draw(canvasRef.current, staticModeRef.current ? 1 : progressRef.current);
    const redraw = () => draw(canvasRef.current, staticModeRef.current ? 1 : progressRef.current);
    window.addEventListener("resize", redraw);
    return () => window.removeEventListener("resize", redraw);
  }, [draw, ready]);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const captions = captionRefs.current.filter(Boolean) as HTMLDivElement[];
    if (!section || captions.length !== chapters.length) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const connection = navigator as Navigator & { connection?: { saveData?: boolean } };
    staticModeRef.current = reduceMotion || Boolean(connection.connection?.saveData);
    if (staticModeRef.current) {
      section.classList.add(styles.static);
      draw(canvasRef.current, 1);
      return;
    }

    const context = gsap.context(() => {
      gsap.set(captions, { autoAlpha: 0, y: 24 });
      gsap.set(captions[0], { autoAlpha: 1, y: 0 });
      const state = { progress: 0 };
      const timeline = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.65,
          invalidateOnRefresh: true,
        },
      });

      timeline.to(state, {
        progress: 1,
        duration: 1,
        onUpdate: () => {
          draw(canvasRef.current, state.progress);
          progressRef.current = state.progress;
        },
      }, 0);

      const span = 1 / chapters.length;
      captions.forEach((caption, index) => {
        const start = index * span;
        const fade = 0.026;
        if (index > 0) {
          timeline.to(caption, { autoAlpha: 1, y: 0, duration: fade }, start + 0.012);
        }
        if (index < captions.length - 1) {
          timeline.to(caption, { autoAlpha: 0, y: -18, duration: fade }, start + span - fade - 0.012);
        }
      });
    }, section);

    return () => context.revert();
  }, [draw]);

  return (
    <section ref={sectionRef} className={styles.section} aria-label="Peak and Panic research story">
      <div className={styles.sticky}>
        <canvas
          ref={canvasRef}
          className={`${styles.canvas} ${ready ? styles.canvasReady : ""}`}
          aria-hidden="true"
        />
        <div className={styles.shade} />
        <div className={styles.copyMask} />
        <div className={styles.grain} />

        <div className={styles.copyStage}>
          {chapters.map((chapter, index) => (
            <div
              ref={(node) => { captionRefs.current[index] = node; }}
              className={styles.chapter}
              key={chapter.eyebrow}
            >
              <p className={styles.eyebrow}>{chapter.eyebrow}</p>
              {index === 0 ? <h1>{chapter.title}</h1> : <h2>{chapter.title}</h2>}
              <p>{chapter.body}</p>
              {chapter.resolve && (
                <a className={styles.enterLink} href="#live-intelligence">
                  Explore live intelligence
                </a>
              )}
            </div>
          ))}
        </div>

        {failed && <p className={styles.fallbackNotice}>Cinematic artwork unavailable. Research platform remains accessible below.</p>}
      </div>
    </section>
  );
}
