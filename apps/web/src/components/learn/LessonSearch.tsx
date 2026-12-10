"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { searchLearning } from "@/lib/learn/search";

const IDEAS = ["Project manager", "C# developer", "System design", "Binary search", "JavaScript"];

/**
 * Finding a lesson from a few typed words: a role, a skill or a topic. It searches the lessons that ship with
 * the application, in the browser, so it answers as you type and nothing is sent anywhere.
 */
export function LessonSearch() {
  const [query, setQuery] = useState("");
  const found = useMemo(() => searchLearning(query), [query]);
  const typed = query.trim();
  const hits = [...found.courses, ...found.lessons];

  return (
    <section className="card lesson-search" aria-labelledby="lesson-search-heading">
      <h2 id="lesson-search-heading" className="sr-only">
        Search the lessons
      </h2>
      <form className="landing-try-form" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="field">
          <label htmlFor="lesson-query">Find a lesson by your role, a skill, or a topic</label>
          <input id="lesson-query" className="input" value={query} maxLength={80} autoComplete="off" placeholder="For example: project manager" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="landing-ideas" aria-label="Examples to try">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" className="chip" onClick={() => setQuery(idea)}>
              {idea}
            </button>
          ))}
        </div>
      </form>
      <div role="status">
        {typed.length >= 2 && hits.length === 0 && <p className="muted">Nothing here teaches that yet. The courses below are what there is so far.</p>}
      </div>
      {hits.length > 0 && (
        <ul className="landing-hits lesson-hits" aria-label="Lessons and courses found">
          {hits.map((hit) => (
            <li key={hit.href}>
              <Link href={hit.href} className="landing-hit">
                <span className="badge">{hit.kind}</span>
                <strong>{hit.title}</strong>
                <span className="hint">
                  {hit.minutes ? `${hit.minutes} minutes. ` : ""}
                  {hit.about}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
