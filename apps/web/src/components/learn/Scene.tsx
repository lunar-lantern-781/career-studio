"use client";

import { useEffect, useId, useRef, useState } from "react";
import { describeScene, type Flow, type Scene as SceneData } from "@/lib/learn/course";
import { NODE, edge, fit, layout, type Box } from "@/lib/learn/sceneLayout";

const MOVING: Flow[] = ["request", "heavy", "probe", "copy"];

/**
 * The picture for one step: boxes for the parts, lines for who talks to whom, and dots moving along the lines
 * that carry something. It is drawn from the step's data and nothing else. People who cannot see it get the
 * same picture in words; people who prefer no motion get it without the moving dots.
 */
export function Scene({ scene, paused, replay }: { scene: SceneData; paused: boolean; replay: number }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [still, setStill] = useState(true); // until we know motion is welcome
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (paused) svg.current?.pauseAnimations?.();
    else svg.current?.unpauseAnimations?.();
  }, [paused, scene, replay]);

  const at = layout(scene.nodes);

  // The view glides to its new size when a step adds or removes boxes (or jumps, for people who prefer no motion).
  const target = fit([...at.values()]);
  const [view, setView] = useState<Box>(target);
  const shown = useRef<Box>(target);
  const targetKey = target.map((n) => n.toFixed(1)).join(" ");
  useEffect(() => {
    const from = shown.current;
    const to = targetKey.split(" ").map(Number) as Box;
    if (still || from.every((n, i) => Math.abs(n - to[i]!) < 0.5)) {
      shown.current = to;
      setView(to);
      return;
    }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 380);
      const eased = 1 - (1 - t) ** 3;
      const next = from.map((n, i) => n + (to[i]! - n) * eased) as Box;
      shown.current = next;
      setView(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [targetKey, still]);

  return (
    <>
      {/* On a narrow screen the picture keeps a readable size and scrolls sideways; it can be scrolled from the keyboard. */}
      <div className="scene-scroll" tabIndex={0} role="group" aria-label="Picture, scrolls sideways on a narrow screen">
      <svg ref={svg} key={replay} className="scene" viewBox={view.map((n) => n.toFixed(1)).join(" ")} role="img" aria-labelledby={`${id}-text`}>
        <defs>
          <marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="scene-arrowhead" />
          </marker>
        </defs>
        {scene.links.map((l, i) => {
          const from = at.get(l.from);
          const to = at.get(l.to);
          if (!from || !to) return null;
          const { x1, y1, x2, y2 } = edge(from, to);
          const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
          return (
            <g key={`${l.from}-${l.to}-${i}`} className={`scene-link${l.flow ? ` is-${l.flow}` : ""}`}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} markerEnd={l.flow === "blocked" ? undefined : `url(#${id}-arrow)`} />
              {l.flow === "blocked" && (
                <text x={mx} y={my + 6} textAnchor="middle" className="scene-cross">
                  ✕
                </text>
              )}
              {l.label &&
                (Math.abs(x2 - x1) < 1 ? (
                  // Between two boxes in one column there is no room on the line: the words go beside it.
                  <text x={x1 - NODE.w / 2 - 8} y={my + 4} textAnchor="end" className="scene-link-label">
                    {l.label}
                  </text>
                ) : (
                  <text x={mx} y={my - 8} textAnchor="middle" className="scene-link-label">
                    {l.label}
                  </text>
                ))}
              {!still &&
                l.flow &&
                MOVING.includes(l.flow) &&
                [0, 1].map((n) =>
                  l.flow === "heavy" ? (
                    <rect key={n} x={-6} y={-6} width={12} height={12} rx={2} className="scene-dot">
                      <animateMotion dur="2.4s" begin={`${n * 1.2}s`} repeatCount="indefinite" path={`M ${x1} ${y1} L ${x2} ${y2}`} />
                    </rect>
                  ) : (
                    <circle key={n} r={l.flow === "probe" ? 4 : 5} className="scene-dot">
                      <animateMotion dur="1.8s" begin={`${n * 0.9}s`} repeatCount="indefinite" path={`M ${x1} ${y1} L ${x2} ${y2}`} />
                    </circle>
                  ),
                )}
            </g>
          );
        })}
        {scene.nodes.map((n) => {
          const p = at.get(n.id)!;
          return (
            // Placed with a style, not an attribute, so a box glides to its new place when a step moves it.
            <g key={n.id} className={`scene-node is-${n.kind}${n.state ? ` is-${n.state}` : ""}`} style={{ transform: `translate(${p.x - NODE.w / 2}px, ${p.y - NODE.h / 2}px)` }}>
              <rect width={NODE.w} height={NODE.h} rx={10} />
              <rect className="scene-node-bar" width={5} height={NODE.h - 14} x={6} y={7} rx={2.5} />
              <text x={NODE.w / 2 + 4} y={n.note ? 21 : 30} textAnchor="middle" className="scene-label">
                {n.label}
              </text>
              {n.note && (
                <text x={NODE.w / 2 + 4} y={38} textAnchor="middle" className="scene-note">
                  {n.note}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      </div>
      <p id={`${id}-text`} className="sr-only">
        {describeScene(scene)}
      </p>
    </>
  );
}
