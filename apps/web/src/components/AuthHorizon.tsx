"use client";

import { useEffect, useRef } from "react";
import { createHorizon, type Horizon, type SceneName } from "@/lib/horizon";
import { Logo } from "./AppShell";

/**
 * The header of the sign-in pages: hills and a sun that drift slowly, with the logo on them. It lives in the layout of those pages, so it stays
 * mounted from one screen to the next and morphs to the new scene instead of starting over. The picture is decoration only (hidden from
 * assistive technology); the shapes are painted from theme tokens by d-auth.css. The server sends the empty frame, the browser draws.
 */
export function AuthHorizon({ scene }: { scene: SceneName }) {
  const svg = useRef<SVGSVGElement>(null);
  const horizon = useRef<Horizon | null>(null);
  const latest = useRef(scene);
  useEffect(() => {
    latest.current = scene;
    horizon.current?.to(scene);
  }, [scene]);
  useEffect(() => {
    if (!svg.current) return;
    const h = createHorizon(svg.current, latest.current);
    horizon.current = h;
    return () => {
      h.destroy();
      horizon.current = null;
    };
  }, []);

  return (
    <div className="auth-hero" data-testid="auth-horizon">
      <svg ref={svg} className="hz" aria-hidden="true" focusable="false" preserveAspectRatio="none">
        <rect className="hz-sky" width="100%" height="100%" />
        <circle data-hz="sun" className="hz-sun" cx="0" cy="0" r="0" />
        <path data-hz="l1" className="hz-l1" />
        <path data-hz="c1" className="hz-contour" />
        <path data-hz="c2" className="hz-contour" />
        <path data-hz="l2" className="hz-l2" />
        <path data-hz="l3" className="hz-l3" />
        <path data-hz="l4" className="hz-l4" />
        <path data-hz="front" className="hz-front" />
      </svg>
      <Logo current={false} />
    </div>
  );
}
