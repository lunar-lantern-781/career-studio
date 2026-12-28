"use client";

import { useEffect, useId, useRef } from "react";
import { focusField, type FormIssue } from "@/lib/formErrors";

/**
 * The notice at the top of a form that did not save: what is not saved, then each thing to fix as a link to its box (opening
 * the tab or section that holds it). It takes focus each time `attempt` goes up, which is when Save fails.
 */
export function FormErrorNotice({ title, issues, attempt, testId = "form-errors" }: { title: string; issues: FormIssue[]; attempt: number; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Read out once, one way or the other. When Save was pressed (attempt > 0) focus moves into the notice, and a screen reader reads
  // its name (the title) as focus lands: it is a labelled group, not an alert, so the same words are not announced twice.
  // When nothing moved focus (autosave found a problem while the person types elsewhere) it is an alert, which is the only way
  // it is heard.
  const focused = attempt > 0;
  useEffect(() => {
    if (attempt > 0 && issues.length > 0) box.current?.focus();
    // Only a new failed save moves focus, not a change to the list while the person fixes things.
  }, [attempt]);
  if (issues.length === 0) return null;
  return (
    <div ref={box} className="notice error form-errors" role={focused ? "group" : "alert"} aria-labelledby={focused ? titleId : undefined} tabIndex={-1} data-testid={testId}>
      <div>
        <strong id={titleId}>{title}</strong>
        <ul>
          {issues.map((i, n) => (
            <li key={`${i.id ?? i.label}-${n}`}>
              {i.id ? (
                <a
                  href={`#${i.id}`}
                  data-testid="form-error-link"
                  onClick={(e) => {
                    e.preventDefault();
                    focusField(i.id, i.reveal);
                  }}
                >
                  {i.label}
                </a>
              ) : (
                i.label
              )}
              {`: ${i.message}`}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
