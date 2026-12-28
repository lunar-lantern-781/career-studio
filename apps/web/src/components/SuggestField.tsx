"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { FieldError } from "@/components/profile/fields";
import { latestSearch, matchParts, stepActive, worthSearching, type LatestSearch, type Suggestion } from "@/lib/suggest";

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Asks the server for suggestions. A rejected promise only means "no suggestions": typing and saving go on. */
  search: (text: string, signal: AbortSignal) => Promise<Suggestion[]>;
  /** What the list holds, in the plural: "universities". Gives the list its name ("Matching universities"). */
  noun: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  maxLength?: number;
  autoComplete?: string;
  testId?: string;
}

/**
 * A text box with suggestions while typing (WAI-ARIA combobox with a list, as the job title box). The text is always the person's
 * own: choosing only fills the box, and anything typed can be saved as it is. The list opens only when the person types.
 */
export function SuggestField({ id, label, value, onChange, search, noun, error, hint, optional, maxLength, autoComplete = "off", testId }: Props) {
  const uid = useId();
  const listId = `${id}-suggestions`;
  const optionId = (i: number) => `${id}-suggestion-${i}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const [typed, setTyped] = useState<string | null>(null); // what was typed since the box was last chosen from or left
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<{ query: string; items: Suggestion[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const [spoken, setSpoken] = useState("");
  const [fit, setFit] = useState<number | null>(null); // how many options there is room for (null: all of them)

  const searchRef = useRef(search);
  searchRef.current = search;
  const asker = useRef<LatestSearch | null>(null);
  if (asker.current === null) {
    asker.current = latestSearch((text, signal) => searchRef.current(text, signal), {
      onAnswer: (query, items) => {
        setAnswer({ query, items });
        setFit(null);
        setFailed(false);
        setActive(-1);
        setSpoken(items.length === 0 ? "No suggestions. You can keep what you typed." : `${items.length} ${items.length === 1 ? "suggestion" : "suggestions"}. Use the arrow keys to choose one.`);
      },
      onFail: () => {
        setAnswer(null);
        setFailed(true);
      },
    });
  }
  useEffect(() => () => asker.current?.cancel(), []);

  const text = typed ?? value;
  const wanted = open && typed !== null && worthSearching(typed) && !failed && answer !== null;
  const all = wanted ? answer.items : [];
  const items = fit === null ? all : all.slice(0, fit);
  const settled = wanted && answer.query === typed.trim(); // the answer is for what is in the box now
  const showNote = settled && items.length === 0;
  const visible = items.length > 0 || showNote;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const choose = (s: Suggestion) => {
    asker.current?.cancel();
    onChange(s.name);
    setTyped(null);
    setAnswer(null);
    close();
    setSpoken(`${s.name} chosen.`);
  };

  const ask = (next: string) => {
    setFailed(false);
    asker.current?.ask(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (visible) {
        // Only the list closes: the form or dialog around the box stays as it is.
        e.preventDefault();
        e.stopPropagation();
      }
      close();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!visible) {
        if (!worthSearching(value)) return;
        e.preventDefault();
        setOpen(true);
        if (typed === null || answer === null) {
          setTyped(value);
          ask(value);
        }
        return;
      }
      e.preventDefault();
      if (items.length > 0) setActive((i) => stepActive(i, e.key === "ArrowDown" ? 1 : -1, items.length));
      return;
    }
    // Enter chooses only a highlighted option; otherwise it does what it always did in the form.
    if (e.key === "Enter" && visible && active >= 0 && items[active]) {
      e.preventDefault();
      choose(items[active]!);
    }
  };

  // Keep the list in view, without a scrollbar of its own: below the box if it fits above the bottom bar and the on-screen
  // keyboard, else above it; if neither side has room for every option, only as many as fit are shown (the best ones).
  // The count only goes down for the same answer, so it settles at once; a new answer or a resize starts again from all of them.
  useLayoutEffect(() => {
    if (!visible) return;
    const GAP = 2; // between options (see the style sheet)
    const place = () => {
      const input = inputRef.current;
      const pop = popRef.current;
      if (!input || !pop) return;
      const vv = window.visualViewport;
      const top0 = vv?.offsetTop ?? 0;
      const height = vv?.height ?? window.innerHeight;
      const phone = window.matchMedia("(max-width: 760px)").matches;
      const reserveBottom = phone ? 96 : 8; // the bar along the bottom of a phone, with room for the home indicator
      const reserveTop = phone ? 64 : 8;
      const r = input.getBoundingClientRect();
      const below = top0 + height - reserveBottom - r.bottom - 14;
      const above = r.top - top0 - reserveTop - 14;
      const rows = [...pop.querySelectorAll<HTMLElement>('[role="option"]')].map((row) => row.offsetHeight);
      const used = rows.reduce((sum, h) => sum + h, 0) + GAP * Math.max(rows.length - 1, 0);
      const chrome = pop.offsetHeight - used;
      const count = (room: number) => {
        let total = chrome;
        let n = 0;
        for (const h of rows) {
          total += h + (n > 0 ? GAP : 0);
          if (total > room) break;
          n++;
        }
        return n;
      };
      const fewest = Math.min(3, rows.length);
      if (fit === null) {
        // All options are showing: choose the side. Below, unless that has room for fewer than four options and above has more.
        const roomy = pop.offsetHeight <= below || count(below) >= Math.min(4, rows.length) || above <= below;
        pop.dataset.placement = roomy ? "below" : "above";
      }
      const room = pop.dataset.placement === "above" ? above : below;
      const n = Math.max(count(room), fewest);
      if (n < rows.length) setFit(n);
    };
    const startOver = () => (fit === null ? place() : setFit(null));
    place();
    const vv = window.visualViewport;
    window.addEventListener("resize", startOver);
    window.addEventListener("scroll", place, true);
    vv?.addEventListener("resize", startOver);
    vv?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", startOver);
      window.removeEventListener("scroll", place, true);
      vv?.removeEventListener("resize", startOver);
      vv?.removeEventListener("scroll", place);
    };
  }, [visible, all, fit]);

  const describedBy = [error ? `${id}-error` : null, hint && !error ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field suggest-field">
      <label htmlFor={id}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      <div className="suggest">
        <input
          ref={inputRef}
          id={id}
          className="input"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && items[active] ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          value={value}
          maxLength={maxLength}
          autoComplete={autoComplete}
          data-testid={testId}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setTyped(next);
            setOpen(true);
            setActive(-1);
            ask(next);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            asker.current?.cancel();
            close();
          }}
        />
        <div ref={popRef} className="suggest-popup" hidden={!visible} data-testid={testId ? `${testId}-popup` : undefined}>
          <ul id={listId} role="listbox" aria-label={`Matching ${noun}`} hidden={items.length === 0}>
            {items.map((s, i) => (
              <li
                key={`${s.name}|${s.detail ?? ""}|${i}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // Keep focus in the box, so choosing with the mouse or a finger does not close the list first.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s)}
              >
                <span className="suggest-name">
                  {matchParts(s.name, text).map((part, n) => (part.hit ? <mark key={n}>{part.text}</mark> : <span key={n}>{part.text}</span>))}
                </span>
                {s.detail && <span className="suggest-sub">{s.detail}</span>}
              </li>
            ))}
          </ul>
          {showNote && <p className="suggest-note">Not in the list? Keep what you typed.</p>}
        </div>
        <span className="sr-only" role="status" aria-live="polite" id={`${uid}-status`}>
          {spoken}
        </span>
      </div>
      {hint && !error && (
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
