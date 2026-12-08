"use client";

import { useEffect, useRef, type CSSProperties } from "react";

/**
 * The picture on the start page: a resume, a job match and a lesson as three panes of glass floating in
 * space, which lean a little towards the pointer. It is decoration only: hidden from screen readers, still
 * for anyone who has asked for less motion, and left out on a small screen where there is no room for it.
 */
export function HomeScene({ match }: { match: number | null }) {
  const scene = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scene.current;
    const area = el?.closest<HTMLElement>(".home-hero");
    if (!el || !area || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const lean = (e: PointerEvent) => {
      const box = area.getBoundingClientRect();
      const [x, y] = [(e.clientX - box.left) / box.width - 0.5, (e.clientY - box.top) / box.height - 0.5];
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--lean-y", `${(x * 16).toFixed(2)}deg`);
        el.style.setProperty("--lean-x", `${(-y * 12).toFixed(2)}deg`);
      });
    };
    const rest = () => {
      el.style.setProperty("--lean-y", "0deg");
      el.style.setProperty("--lean-x", "0deg");
    };
    area.addEventListener("pointermove", lean);
    area.addEventListener("pointerleave", rest);
    return () => {
      cancelAnimationFrame(frame);
      area.removeEventListener("pointermove", lean);
      area.removeEventListener("pointerleave", rest);
    };
  }, []);

  const shown = match ?? 86;
  return (
    <div className="home-scene" aria-hidden="true">
      <div className="home-scene-space" ref={scene}>
        <span className="home-orb is-a" />
        <span className="home-orb is-b" />

        <div className="home-pane is-resume">
          <span className="home-pane-tag">Resume</span>
          <span className="home-line is-name" />
          <span className="home-line is-short" />
          <span className="home-line" />
          <span className="home-line" />
          <span className="home-line is-mid" />
          <span className="home-chips">
            <i />
            <i />
            <i />
          </span>
        </div>

        <div className="home-pane is-match">
          <span className="home-pane-tag">Job match</span>
          <span className="home-ring" style={{ "--match": shown } as CSSProperties}>
            <b>{shown}%</b>
          </span>
          <span className="home-line is-mid" />
        </div>

        <div className="home-pane is-learn">
          <span className="home-pane-tag">Learn</span>
          <span className="home-bars">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}
