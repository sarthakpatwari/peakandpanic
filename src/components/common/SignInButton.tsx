import type { CSSProperties } from "react";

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

export default function SignInButton() {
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
