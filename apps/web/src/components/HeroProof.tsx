"use client";

import { useEffect, useRef } from "react";

/**
 * The picture beside the visitor's start page: a tailored resume as it looks once the job has been read, with the
 * changes marked (struck words, new words, what waits for a yes or no). Decoration for those who can see it: hidden
 * from screen readers, because the promise is already in the page's own words. The sheet leans a little towards the
 * pointer and settles straight on hover; it does neither for anyone who has asked for less motion. No image request.
 */
export function HeroProof() {
  const fig = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = fig.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const lean = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const [x, y] = [(e.clientX - box.left) / box.width - 0.5, (e.clientY - box.top) / box.height - 0.5];
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--lean-y", `${(x * 3).toFixed(2)}deg`);
        el.style.setProperty("--lean-x", `${(-y * 2).toFixed(2)}deg`);
      });
    };
    const rest = () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("--lean-y");
      el.style.removeProperty("--lean-x");
    };
    el.addEventListener("pointermove", lean);
    el.addEventListener("pointerleave", rest);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", lean);
      el.removeEventListener("pointerleave", rest);
    };
  }, []);

  return (
    <figure className="dh-proof" ref={fig} aria-hidden="true">
      <div className="dh-scene">
        <span className="dh-blob is-1" />
        <span className="dh-blob is-2" />
        <span className="dh-blob is-3" />
        <div className="dh-ghost">
          <i />
          <i />
          <i className="s" />
          <i />
          <i className="s" />
        </div>
        <svg className="dh-pencil" viewBox="0 0 80 80">
          <path d="M14 64l6-18 36-36c3-3 7-3 10 0s3 7 0 10L30 56z" />
          <path d="M50 16l12 12M20 46l12 12" />
          <path d="M14 64l12-4" />
        </svg>
        <svg className="dh-squiggle" viewBox="0 0 120 30">
          <path d="M4 18c10-12 18-12 24 0s14 12 22 0 16-12 24 0 14 12 22 0 12-10 20-4" />
        </svg>
      </div>
      <div className="dh-sheet">
        <p className="dh-for">
          Tailored to <strong>Senior Backend Engineer</strong>, Northwind Freight
        </p>
        <p className="dh-name">Priya Raman</p>
        <p className="dh-role">Backend engineer · Chicago</p>
        <ul className="dh-lines">
          <li>
            Built <del>backend services</del> <ins>event-driven C# services</ins> that move 2 million shipment updates a day.
            <span className="dh-note">Reworded</span>
          </li>
          <li className="is-moved">
            Moved the billing database to SQL Server 2022 with no downtime.
            <span className="dh-note">Moved up: the job asks for SQL Server</span>
          </li>
          <li>
            Cut API response times by 40% <del>on the team</del> <ins>across 12 REST APIs</ins> in ASP.NET Core.
            <span className="dh-note">Reworded</span>
          </li>
          <li className="is-ask">
            Kafka is asked for. Your resume does not say it.
            <span className="dh-note">Waits for your yes or no</span>
          </li>
        </ul>
      </div>
      <figcaption className="dh-tallies">
        <span className="dh-tally">
          <b>3</b> reworded
        </span>
        <span className="dh-tally">
          <b>1</b> moved up
        </span>
        <span className="dh-tally">
          <b>1</b> waits for you
        </span>
        <span className="dh-tally is-zero">
          <b>0</b> made up
        </span>
        <span className="dh-cap">Every change is shown to you before the file is made.</span>
      </figcaption>
    </figure>
  );
}
