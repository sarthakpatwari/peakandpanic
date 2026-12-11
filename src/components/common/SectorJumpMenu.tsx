"use client";

import { useRef } from "react";

type SectorJumpItem = {
  id: string;
  name: string;
};

const sectorTargets: Record<string, string> = {
  "banking-credit-liquidity": "banking-credit-liquidity",
  automobiles: "automobiles",
  "infrastructure-capex": "infrastructure-capex",
  "travel-transportation": "travel-title",
  "it-technology": "it-title",
  "government-fiscal-context": "fiscal-context-title",
  energy: "energy-title",
  "consumer-fmcg": "consumer-title",
  "metals-mining": "metals-title",
  "real-estate": "real-estate-title",
  "pharma-healthcare": "pharma-title",
};

export function SectorJumpMenu({ sectors }: { sectors: SectorJumpItem[] }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const orderedSectors = [...sectors].sort((left, right) => left.name.localeCompare(right.name));

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  return (
    <nav className="sector-jump" aria-label="Jump to sector">
      <div className="wrap sector-jump__inner">
        <details ref={menuRef} className="sector-jump__menu">
          <summary>
            <span>Jump to sector</span>
            <span className="sector-jump__chevron" aria-hidden="true" />
          </summary>
          <div className="sector-jump__list">
            {orderedSectors.map((sector) => (
              <a key={sector.id} href={`#${sectorTargets[sector.id]}`} onClick={closeMenu}>
                {sector.name}
              </a>
            ))}
          </div>
        </details>
      </div>
    </nav>
  );
}
