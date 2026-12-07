"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useCinematicFrames } from "./useCinematicFrames";
import styles from "./CinematicIntro.module.css";

gsap.registerPlugin(ScrollTrigger);

const chapters = [
  {
    eyebrow: "Financial intelligence",
    title: <>Markets move in noise. We look for the signal.</>,
    body: "A clearer view of the global forces, Indian markets and business fundamentals moving capital.",
  },
  {
    eyebrow: "Global context",
    title: <>Global context. <span className={styles.gold}>Indian consequences.</span></>,
    body: "Follow the connections between rates, currencies, commodities, liquidity and domestic risk assets.",
  },
  {
    eyebrow: "India intelligence",
    title: <>India, beyond the headline.</>,
    body: "Official macro releases and market signals organised around the questions investors actually ask.",
  },
  {
    eyebrow: "Sector Pulse",
    title: <>Read the economy one sector at a time.</>,
    body: "Banking, mobility, infrastructure, travel and the digital economy—tracked through authenticated sources.",
  },
  {
    eyebrow: "Research discipline",
    title: <>Official sources. Transparent methodology.</>,
    body: "Every published observation retains its period, provenance and validation context. Unavailable data remains unavailable.",
  },
  {
    eyebrow: "Fundamental research",
    title: <>Evidence first. <span className={styles.gold}>Conviction second.</span></>,
    body: "Financial models and business analysis designed to separate a compelling narrative from a defensible investment case.",
  },
  {
    eyebrow: "Peak & Panic",
    title: <>Financial intelligence for deeper conviction.</>,
    body: "Enter the live platform to explore markets, macro indicators and sector intelligence.",
    resolve: true,
  },
];

export default function CinematicIntro() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const captionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const progressRef = useRef(0);
  const staticModeRef = useRef(false);
  const [activeChapter, setActiveChapter] = useState(0);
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
      let previousChapter = 0;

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
          section.style.setProperty("--chapter-progress", String(state.progress));
          const chapter = Math.min(chapters.length - 1, Math.floor(state.progress * chapters.length));
          if (chapter !== previousChapter) {
            previousChapter = chapter;
            setActiveChapter(chapter);
          }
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

        <div className={styles.topline} aria-hidden="true">
          <span>Peak &amp; Panic</span>
          <span className={styles.toplineRule} />
          <span>Scroll to investigate</span>
        </div>

        <div className={styles.copyStage}>
          {chapters.map((chapter, index) => (
            <div
              ref={(node) => { captionRefs.current[index] = node; }}
              className={styles.chapter}
              key={chapter.eyebrow}
            >
              {chapter.resolve && (
                <Image
                  className={styles.resolveLogo}
                  src="/images/04-horizontal-emerald.png"
                  width={2172}
                  height={724}
                  alt="Peak and Panic"
                  priority={false}
                />
              )}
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

        {!failed && (
          <div className={styles.progress} aria-hidden="true">
            <span>{String(activeChapter + 1).padStart(2, "0")}</span>
            <span className={styles.progressTrack} />
            <span>{String(chapters.length).padStart(2, "0")}</span>
          </div>
        )}
        {failed && <p className={styles.fallbackNotice}>Cinematic artwork unavailable. Research platform remains accessible below.</p>}
      </div>
    </section>
  );
}
