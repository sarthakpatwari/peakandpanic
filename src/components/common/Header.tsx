"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { mountSpotlightTabs } from "./spotlight/controller";
import "./spotlight/spotlight.css";

// Durations/delays copied from the Uiverse original, in order.
const LIQUID_LAYERS = [
  { delay: "0s", duration: "25s" },
  { delay: "0.15s", duration: "15.9s" },
  { delay: "0.53s", duration: "26.4s" },
  { delay: "0.45s", duration: "17.8s" },
  { delay: "1.6s", duration: "19.2s" },
  { delay: "1.6s", duration: "29.2s" },
  { delay: "1.6s", duration: "20.2s" },
] as const;

function SignInButton() {
  return (
    <div className="nav__sign-in-slot" data-part="tab">
      <div className="nav__sign-in-scale">
        <div className="nav__sign-in-interaction">
          {/* From Uiverse.io by dexter-st */}
          <div className="btn-wrapper">
            <div className="light" aria-hidden="true" />
            {LIQUID_LAYERS.map((layer, index) => (
              <div
                key={index}
                className="gradient-layer"
                style={{ "--layer-duration": layer.duration, "--layer-delay": layer.delay } as CSSProperties}
                aria-hidden="true"
              />
            ))}
            <button className="gradient-btn" type="button">Sign In</button>
            <div className="text-overlay" aria-hidden="true">Sign In</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Header() {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (headerRef.current) return mountSpotlightTabs(headerRef.current);
  }, [pathname]);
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
    <header className="nav" ref={headerRef} aria-label="Primary navigation">
      <div className="nav__lighting" aria-hidden="true">
        <div className="nav__beam-clip"><canvas data-part="beam" className="nav__beam" width="360" height="400" /></div>
        <div className="nav__floor-clip"><div data-part="floor" className="nav__floor" /></div>
        <div className="nav__rim" />
        <div data-part="rimlight" className="nav__rimlight" />
        <div data-part="hover" className="nav__pill nav__hover" />
        <div className="nav__active-clip">
          <div data-part="active" className="nav__pill nav__active"><div data-part="caustic" className="nav__caustic" /></div>
        </div>
      </div>
      <nav className="nav__links" aria-label="Primary navigation">
        <Link href="/#about" className="nav__item" data-part="tab">About Us</Link>
        <Link href="/#offerings" className="nav__item" data-part="tab" onClick={handleOfferingsClick}>
          Our Offerings
        </Link>
      </nav>
      <Link href="/" className="nav__logo" aria-label="Peak and Panic home">
        <img src="/images/04-horizontal-glacier.png" width="2172" height="724" alt="Peak and Panic" />
      </Link>
      <SignInButton />
    </header>
  );
}
