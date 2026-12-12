"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const PARTICLE_COUNT = 46;
const RAY_COUNT = 9;

type DustParticle = { x: number; y: number; radius: number; speed: number; phase: number };

function seededParticles(): DustParticle[] {
  let seed = 0x50616e69;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: PARTICLE_COUNT }, () => ({
    x: random(),
    y: random(),
    radius: 0.45 + random() * 1.05,
    speed: 0.012 + random() * 0.02,
    phase: random() * Math.PI * 2,
  }));
}

const DUST = seededParticles();

function SpotlightLighting() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let animationFrame = 0;
    let width = 0;
    let height = 0;
    let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let documentVisible = !document.hidden;

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(bounds.width, 1);
      height = Math.max(bounds.height, 1);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);
      const seconds = time / 1000;
      const centreX = width / 2;
      const sourceY = height * 0.32;
      const floorY = height * 0.77;

      context.save();
      context.globalCompositeOperation = "screen";
      const beam = context.createLinearGradient(centreX, sourceY, centreX, floorY);
      beam.addColorStop(0, "rgba(190, 214, 255, 0.22)");
      beam.addColorStop(0.45, "rgba(96, 128, 255, 0.11)");
      beam.addColorStop(1, "rgba(60, 40, 210, 0)");
      context.fillStyle = beam;
      context.beginPath();
      context.moveTo(centreX - width * 0.13, sourceY);
      context.lineTo(centreX + width * 0.13, sourceY);
      context.lineTo(centreX + width * 0.34, floorY);
      context.lineTo(centreX - width * 0.34, floorY);
      context.closePath();
      context.fill();

      for (let index = 0; index < RAY_COUNT; index += 1) {
        const offset = index - (RAY_COUNT - 1) / 2;
        const breath = reducedMotion ? 0 : Math.sin(seconds * (0.48 + index * 0.025) + index) * 0.012;
        const rayWidth = width * (0.012 + (index % 3) * 0.004);
        const endX = centreX + offset * width * (0.055 + breath);
        const gradient = context.createLinearGradient(centreX, sourceY, endX, floorY);
        gradient.addColorStop(0, "rgba(190, 214, 255, 0.28)");
        gradient.addColorStop(0.5, "rgba(96, 128, 255, 0.12)");
        gradient.addColorStop(1, "rgba(60, 40, 210, 0)");
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(centreX + offset * 2 - rayWidth, sourceY);
        context.lineTo(centreX + offset * 2 + rayWidth, sourceY);
        context.lineTo(endX + rayWidth * 2.3, floorY);
        context.lineTo(endX - rayWidth * 2.3, floorY);
        context.closePath();
        context.fill();
      }

      for (const particle of DUST) {
        const drift = reducedMotion ? 0 : (seconds * particle.speed + particle.phase) % 1;
        const x = ((particle.x + drift * 0.17) % 1) * width;
        const y = particle.y * height + (reducedMotion ? 0 : Math.sin(seconds * 0.7 + particle.phase) * 3);
        const alpha = 0.15 + (reducedMotion ? 0.1 : (Math.sin(seconds * 1.1 + particle.phase) + 1) * 0.09);
        context.fillStyle = `rgba(190, 214, 255, ${alpha})`;
        context.beginPath();
        context.arc(x, y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }

      const bloom = context.createRadialGradient(centreX, floorY, 0, centreX, floorY, width * 0.31);
      bloom.addColorStop(0, "rgba(190, 214, 255, 0.22)");
      bloom.addColorStop(0.28, "rgba(96, 128, 255, 0.13)");
      bloom.addColorStop(0.7, "rgba(60, 40, 210, 0.06)");
      bloom.addColorStop(1, "rgba(60, 40, 210, 0)");
      context.fillStyle = bloom;
      context.fillRect(0, floorY - height * 0.22, width, height * 0.45);
      context.restore();
    };

    const tick = (time: number) => {
      draw(time);
      if (!reducedMotion && documentVisible) animationFrame = window.requestAnimationFrame(tick);
    };
    const start = () => {
      window.cancelAnimationFrame(animationFrame);
      draw(performance.now());
      if (!reducedMotion && documentVisible) animationFrame = window.requestAnimationFrame(tick);
    };

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotion = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      start();
    };
    const handleVisibility = () => {
      documentVisible = !document.hidden;
      if (documentVisible) start();
      else window.cancelAnimationFrame(animationFrame);
    };
    const resizeObserver = new ResizeObserver(() => {
      resize();
      start();
    });

    resizeObserver.observe(canvas);
    motionQuery.addEventListener("change", handleMotion);
    document.addEventListener("visibilitychange", handleVisibility);
    resize();
    start();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      motionQuery.removeEventListener("change", handleMotion);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className="nav__spotlight-canvas" aria-hidden="true" />;
}

function GridIcon() {
  return (
    <svg className="nav__grid-icon" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1.5" y="1.5" width="5" height="5" rx="1" />
      <rect x="11.5" y="1.5" width="5" height="5" rx="1" />
      <rect x="1.5" y="11.5" width="5" height="5" rx="1" />
      <rect x="11.5" y="11.5" width="5" height="5" rx="1" />
    </svg>
  );
}

export default function Header() {
  const pathname = usePathname();
  const handleOfferingsClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== "/") return;
    const offerings = document.getElementById("offerings");
    if (!offerings) return;
    event.preventDefault();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.history.pushState(null, "", "#offerings");
    offerings.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  };

  return (
    <header className="nav">
      <SpotlightLighting />
      <Link href="/" className="nav__logo" aria-label="Peak and Panic home">
        <img src="/images/04-horizontal-blue.png" width="2105" height="631" alt="Peak and Panic" />
      </Link>
      <nav className="nav__spotlight" aria-label="Primary navigation">
        <Link href="/#offerings" className="nav__offerings" onClick={handleOfferingsClick}>
          <GridIcon />
          <span>Our Offerings</span>
        </Link>
      </nav>
      <button className="nav__sign-in" type="button">Sign In</button>
    </header>
  );
}
