"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type TabItem = { id: string; label: ReactNode; note?: ReactNode; disabled?: boolean };

/** Which tab a key moves to, or null when the key is not one the tablist handles. Wraps round; skips disabled tabs. */
export function nextTabId(tabs: readonly TabItem[], current: string, key: string): string | null {
  const enabled = tabs.filter((t) => !t.disabled);
  if (enabled.length === 0) return null;
  if (key === "Home") return enabled[0]!.id;
  if (key === "End") return enabled[enabled.length - 1]!.id;
  if (key !== "ArrowRight" && key !== "ArrowLeft") return null;
  const at = enabled.findIndex((t) => t.id === current);
  const step = key === "ArrowRight" ? 1 : -1;
  return enabled[(at + step + enabled.length) % enabled.length]!.id;
}

/** The tab that takes the tab stop: the chosen one when it is an enabled tab, otherwise the first enabled one. */
export function focusableTabId(tabs: readonly TabItem[], value: string): string | null {
  const enabled = tabs.filter((t) => !t.disabled);
  return enabled.some((t) => t.id === value) ? value : (enabled[0]?.id ?? null);
}

/** One keyboard handler for every tablist: Left/Right (wrapping), Home and End move the selection and the focus. */
export function useTabKeys(tabs: readonly TabItem[], current: string, onChange: (id: string) => void, focus: (id: string) => void) {
  return (e: KeyboardEvent) => {
    const to = nextTabId(tabs, current, e.key);
    if (to === null) return;
    e.preventDefault();
    onChange(to);
    focus(to);
  };
}

type TabsProps = {
  /** The accessible name of the tablist. */
  label: string;
  tabs: readonly TabItem[];
  value: string;
  onChange: (id: string) => void;
  /** Ids are `${tabPrefix}-${id}` and `${panelPrefix}-${id}`, the panel being the one the tab controls. */
  tabPrefix: string;
  panelPrefix: string;
  /** Lets a caller focus a tab from elsewhere (for example after a link that jumps to it). */
  tabRef?: (id: string, el: HTMLButtonElement | null) => void;
  /** Wrap onto a second row instead of sliding sideways. */
  wrap?: boolean;
  className?: string;
};

/** The one tab strip (D's soft pill track). Slides sideways when it does not fit, with a fade at the edge that has more, and keeps the chosen tab in view. */
export function Tabs({ label, tabs, value, onChange, tabPrefix, panelPrefix, tabRef, wrap = false, className }: TabsProps) {
  const list = useRef<HTMLDivElement>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const [more, setMore] = useState({ start: false, end: false });
  // A strip that does not fit wraps onto a second row, so every tab can be seen: nothing is cut off with only a fade to say there is more.
  const [overflowed, setOverflowed] = useState(false);

  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    if (!wrap && el.scrollWidth > el.clientWidth + 2) setOverflowed(true);
    const start = el.scrollLeft > 2;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
  }, [wrap]);

  // Unwrapped to try a new width: measured before the screen is drawn, so a strip that still does not fit never shows as cut off.
  // Just wrapped: measured too, so the "more this way" fade goes, as nothing is out of view any more.
  useLayoutEffect(() => {
    measure();
  }, [overflowed, measure]);

  useEffect(() => {
    measure();
    // Only a new width can change what fits. A phone's address bar changes the height alone, many times: the strip keeps its rows then.
    let width = window.innerWidth;
    const resized = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      setOverflowed(false); // measured again by the layout effect above
      measure(); // for a strip that was not wrapped, which draws nothing new
    };
    window.addEventListener("resize", resized);
    // A label that grows (a count arriving) can push the strip past its width without any resize of the window.
    // Measured again only when a width changed: a strip that wraps changes its height, and measuring on that would undo the wrap.
    const widths = new Map<Element, number>();
    const watch =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            let changed = false;
            for (const e of entries) {
              const w = Math.round(e.contentRect.width);
              if (widths.get(e.target) !== w) {
                widths.set(e.target, w);
                changed = true;
              }
            }
            if (changed) measure();
          });
    if (list.current) {
      watch?.observe(list.current);
      for (const child of Array.from(list.current.children)) watch?.observe(child);
    }
    return () => {
      window.removeEventListener("resize", resized);
      watch?.disconnect();
    };
  }, [measure, tabs.length]);

  // Keep the chosen tab inside the visible strip (sideways only: the page is never scrolled).
  useEffect(() => {
    const el = list.current;
    const tab = buttons.current[value];
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    const left = tab.offsetLeft - el.offsetLeft;
    if (left < el.scrollLeft) el.scrollLeft = left - 24;
    else if (left + tab.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = left + tab.offsetWidth - el.clientWidth + 24;
    measure();
  }, [value, measure]);

  const tabStop = focusableTabId(tabs, value);
  const onKeyDown = useTabKeys(tabs, value, onChange, (id) => buttons.current[id]?.focus());

  return (
    <div className={["tabs-strip", wrap || overflowed ? "is-wrap" : "", className ?? ""].filter(Boolean).join(" ")} data-more-start={more.start} data-more-end={more.end}>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} onScroll={measure}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              buttons.current[t.id] = el;
              tabRef?.(t.id, el);
            }}
            type="button"
            role="tab"
            id={`${tabPrefix}-${t.id}`}
            aria-selected={value === t.id}
            aria-controls={`${panelPrefix}-${t.id}`}
            tabIndex={tabStop === t.id ? 0 : -1}
            disabled={t.disabled}
            onClick={() => onChange(t.id)}
          >
            {t.label}
            {t.note !== undefined && t.note !== null && t.note !== false && <span className="tab-note">{t.note}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

type SegmentedProps = {
  label: string;
  options: readonly { id: string; label: ReactNode }[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
};

/** A small filter or view switch: a group of buttons, one pressed. Not a tab strip: it does not control panels. */
export function Segmented({ label, options, value, onChange, className }: SegmentedProps) {
  return (
    <div className={["tabs", "segmented", className ?? ""].filter(Boolean).join(" ")} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
