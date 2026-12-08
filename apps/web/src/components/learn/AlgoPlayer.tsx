"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ALGO_LANGUAGES, ALGORITHMS, exampleFrames, MARK_WORDS, type AlgoInput, type AlgoKey, type AlgoLanguage, type Algorithm, type CellMark } from "@/lib/learn/algo";
import { AlgoCells } from "./AlgoCells";

const SPEEDS = [
  { label: "Slow", ms: 1600 },
  { label: "Normal", ms: 900 },
  { label: "Fast", ms: 400 },
] as const;

const LEGEND: CellMark[] = ["active", "swap", "queued", "out", "done", "match"];

/**
 * An algorithm to watch, like a short video: a screen where the structure is drawn as boxes that move, a
 * caption saying what just happened, and a bar to play, pause, step and drag to any moment. The person can
 * give their own input, and under the screen the program's running line follows in the language they choose.
 * The frames come from really running the algorithm on their input (see lib/learn/algo): nothing is scripted.
 * It only plays when asked to, and a pause is one press away.
 */
export function AlgoPlayer({ algo }: { algo: AlgoKey }) {
  const algorithm: Algorithm = ALGORITHMS[algo];
  const [draft, setDraft] = useState<AlgoInput>(algorithm.example);
  const [input, setInput] = useState<AlgoInput>(algorithm.example);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [language, setLanguage] = useState<AlgoLanguage>("JavaScript");
  const [error, setError] = useState<string | null>(null);

  const frames = useMemo(() => {
    const ran = algorithm.run(input);
    // What is played has already been accepted, so this cannot fail; the example is the fallback all the same.
    return "frames" in ran ? ran.frames : exampleFrames(algo);
  }, [algorithm, algo, input]);
  const frame = frames[Math.min(at, frames.length - 1)]!;
  const last = at >= frames.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (last) return setPlaying(false);
    const timer = window.setTimeout(() => setAt((a) => a + 1), SPEEDS[speed]!.ms);
    return () => window.clearTimeout(timer);
  }, [playing, at, last, speed]);

  const use = (next: AlgoInput) => {
    const ran = algorithm.run(next);
    if ("error" in ran) return setError(ran.error);
    setError(null);
    setInput(next);
    setAt(0);
    setPlaying(false);
  };

  const code = algorithm.code[language];
  const running = code.points[frame.point];
  const marksShown = LEGEND.filter((m) => frames.some((f) => Object.values(f.marks).includes(m) || (f.tree ?? []).some((n) => n.mark === m) || (f.list?.nodes ?? []).some((n) => n.mark === m)));

  return (
    <div className="algo-player" role="group" aria-label={`${algorithm.title}: watch it run`}>
      <form
        className="algo-inputs"
        onSubmit={(e) => {
          e.preventDefault();
          use(draft);
        }}
      >
        {algorithm.fields.map((field) => (
          <div key={field.key} className={`field${field.key === "target" ? " is-short" : ""}`}>
            <label htmlFor={`algo-${field.key}`}>{field.label}</label>
            <input
              id={`algo-${field.key}`}
              className="input"
              value={draft[field.key]}
              maxLength={60}
              inputMode={field.key === "target" ? "numeric" : undefined}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={`algo-${field.key}-hint`}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
            />
            <span id={`algo-${field.key}-hint`} className="hint">
              {field.hint}
            </span>
          </div>
        ))}
        <div className="algo-inputs-actions">
          <button type="submit" className="btn">
            Use my values
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDraft(algorithm.example);
              use(algorithm.example);
            }}
          >
            Example
          </button>
        </div>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
      </form>

      {/* The screen: what is being taught, drawn as boxes, with a caption under it saying what just happened. */}
      <div className="algo-screen">
        <span className="algo-screen-title">{algorithm.title}</span>
        <AlgoCells picture={frame} bars={algorithm.bars} label={algorithm.cellsLabel} stackLabel={algorithm.stackLabel} />
        {at === 0 && !playing && (
          // For the mouse only: the Play button below does the same and is the one the keyboard and screen readers get.
          <button type="button" className="algo-bigplay" tabIndex={-1} aria-hidden="true" onClick={() => setPlaying(true)}>
            ▶
          </button>
        )}
        {/* Read out when the person steps; left quiet while it plays, or it would talk over itself. */}
        <p className={`algo-note${frame.result !== undefined ? " is-result" : ""}`} aria-live={playing ? "off" : "polite"}>
          {frame.note}
          {frame.result !== undefined && (
            <>
              {" "}
              <strong>
                Returns <code>{frame.result}</code>.
              </strong>
            </>
          )}
        </p>
      </div>

      <div className="algo-controls">
        <button type="button" className="btn btn-primary algo-play" onClick={() => (last ? (setAt(0), setPlaying(true)) : setPlaying((p) => !p))}>
          {playing ? "Pause" : last ? "Play again" : "Play"}
        </button>
        <button type="button" className="btn" onClick={() => (setPlaying(false), setAt((a) => Math.max(0, a - 1)))} disabled={at === 0}>
          Step back
        </button>
        <button type="button" className="btn" onClick={() => (setPlaying(false), setAt((a) => Math.min(frames.length - 1, a + 1)))} disabled={last}>
          Step
        </button>
        {/* The bar a video has: drag it, or use the arrow keys on it, to go to any moment. */}
        <input
          type="range"
          className="algo-seek"
          aria-label="Position in the animation"
          aria-valuetext={`Moment ${Math.min(at, frames.length - 1) + 1} of ${frames.length}`}
          min={1}
          max={frames.length}
          value={Math.min(at, frames.length - 1) + 1}
          style={{ "--done": `${(Math.min(at, frames.length - 1) / Math.max(1, frames.length - 1)) * 100}%` } as CSSProperties}
          onChange={(e) => (setPlaying(false), setAt(Number(e.target.value) - 1))}
        />
        <span className="algo-count">
          Moment {Math.min(at, frames.length - 1) + 1} of {frames.length}
        </span>
        <button type="button" className="btn" onClick={() => (setPlaying(false), setAt(0))} disabled={at === 0}>
          Restart
        </button>
        <label className="algo-select">
          Speed
          <select className="input" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s, i) => (
              <option key={s.label} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="algo-select">
          Language
          <select className="input" value={language} onChange={(e) => setLanguage(e.target.value as AlgoLanguage)}>
            {ALGO_LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="code-view algo-code">
        <div className="code-pane">
          <h3>Program ({language})</h3>
          <ol className="code-lines" tabIndex={0} aria-label="Program, line by line">
            {code.text.split("\n").map((text, i) => (
              <li key={i} className={running === i + 1 ? "is-running" : undefined} aria-current={running === i + 1 ? "step" : undefined}>
                <span className="code-gutter" aria-hidden="true">
                  {running === i + 1 ? "▶" : i + 1}
                </span>
                <code>{text || " "}</code>
              </li>
            ))}
          </ol>
        </div>
        <div className="code-state">
          <section className="code-panel is-variables" aria-label="Variables">
            <h3>Variables</h3>
            <table>
              <tbody>
                {frame.variables.map((v) => (
                  <tr key={v.name} className={v.changed ? "is-changed" : undefined}>
                    <th scope="row">{v.name}</th>
                    <td>
                      <code>{v.value}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <ul className="algo-legend" aria-label="What the colours mean">
            {marksShown.map((m) => (
              <li key={m} className={`is-${m}`}>
                {MARK_WORDS[m]}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
