# UX and data reliability validation

Branch: `ux-data-reliability`

Deployment: none

## Phase 1: data trust

- Quote cards now show an observation timestamp and distinguish recent provider values from last available values. Saved fallback quotes are explicitly labeled and are excluded from the recent quote count.
- When a provider refresh fails or omits an instrument, the homepage retains only that instrument's last validated quote, keeps its original observation timestamp, and labels it `Stale · last validated quote`. A fresh validated response replaces the retained quote. With no validated quote available, the card shows unavailable data.
- Provider chart series with an internal missing observation are withheld. Shared line charts keep missing slots blank and do not connect across them.
- RBI actual and derived values use solid chart segments; RBI projections use separate dashed segments and a visible key. The existing source tables still identify each observation.

## Phase 2: navigation and consistency

- At widths up to 700px, a native `details` menu replaces the compressed header links. The official logo, sign-in button, desktop spotlight and existing typography remain in place.
- Escape closes the mobile menu and returns focus to its summary. The two links appear in the accessibility tree when expanded. Desktop links and spotlight remain available above 700px.
- Unavailable market cards retain the same chart frame and card dimensions as cards with data. The offerings heading reflects the three rendered offerings.
- Deep links to content headings clear the sticky header.
- ESLint ignores generated `.agents` skills and screenshot artifacts; source lint rules remain in force.

## Checks

| Check | Result |
| --- | --- |
| Existing and added tests (`npm.cmd test`) | 153 passed, 0 failed |
| Provider failures | Collector and homepage-state tests cover partial and total failures, saved quote restoration, invalid saved values, and recovery. A local production-mode browser test returned validated quotes, then HTTP 503; all five cards retained their values and timestamps with a stale label. |
| Missing chart observations | New test confirms no segment crosses a gap; parser withholds a gapped provider chart |
| Quote freshness | New test covers saved, old, closed-session and future-dated values |
| Mobile navigation | Inspected at 400px; menu opened, links appeared, Escape dismissed it |
| Responsive layout | Inspected desktop at 1142px and mobile at 400px; no visible horizontal clipping in the reviewed sections. Rechecked the desktop commodity rows after adding the stale label. |
| Keyboard/deep links | Menu used native summary semantics; Escape and heading clearance verified |
| Lint / typecheck / production build / `git diff --check` | Passed |

## Screenshots

The before screenshots are from the currently deployed production site; the after screenshots are from the local feature branch. Quote availability differs between those environments.

| View | Before | After |
| --- | --- | --- |
| Offerings, desktop | [Before](before/home-offerings-desktop.png) | [After](after/home-offerings-desktop.png) |
| Offerings, mobile | [Before](before/home-offerings-mobile.png) | [After](after/home-offerings-mobile.png) |
| Mobile header | [Before](before/india-markets-mobile-navigation.png) | [After, menu open](after/mobile-navigation.png) |
| India Markets data, mobile | [Before](before/india-markets-mobile-data.png) | [After, unavailable](after/india-markets-mobile.png) |
| RBI growth chart | — | [After, solid and dashed series](after/rbi-growth-chart-desktop.png) |

No financial data source, quote endpoint, financial calculation or scheduled workflow was replaced or removed. The quote parser retains its API shape; it withholds only a chart that would otherwise bridge an internal missing observation.
