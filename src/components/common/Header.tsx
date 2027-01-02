"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { mountSpotlightTabs } from "./spotlight/controller";
import SignInButton from "./SignInButton";
import "./spotlight/spotlight.css";

export default function Header({ signInButton = <SignInButton /> }: { signInButton?: ReactNode }) {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const mobileMenuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 701px)");
    let unmountSpotlight: (() => void) | undefined;
    const sync = () => {
      unmountSpotlight?.();
      unmountSpotlight = media.matches && headerRef.current ? mountSpotlightTabs(headerRef.current) : undefined;
      if (media.matches && mobileMenuRef.current) mobileMenuRef.current.open = false;
    };
    sync();
    media.addEventListener("change", sync);
    return () => { media.removeEventListener("change", sync); unmountSpotlight?.(); };
  }, [pathname]);
  useEffect(() => {
    if (pathname !== "/") return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const menu = mobileMenuRef.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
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
      <details className="nav__mobile" ref={mobileMenuRef} onKeyDown={(event) => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
        <summary aria-label="Navigation menu">Menu</summary>
        <nav className="nav__mobile-links" aria-label="Mobile primary navigation">
          <Link href="/#about" onClick={() => { if (mobileMenuRef.current) mobileMenuRef.current.open = false; }}>About Us</Link>
          <Link href="/#offerings" onClick={(event) => { handleOfferingsClick(event); if (mobileMenuRef.current) mobileMenuRef.current.open = false; }}>Our Offerings</Link>
          {pathname === "/" && <button className="nav__mobile-sign-in" type="button">Sign In</button>}
        </nav>
      </details>
      {signInButton}
    </header>
  );
}
