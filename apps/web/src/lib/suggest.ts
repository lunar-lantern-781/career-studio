/** Logic behind the suggestion boxes in Profile > Education (ADR 0057). No React here, so it can be tested on its own. */

export interface Suggestion {
  name: string;
  /** Quiet extra text: the country of a university, the short form of a degree. */
  detail?: string | null;
}

export const SUGGEST_MIN = 2;
export const SUGGEST_DELAY_MS = 200;

/** Suggestions are asked for only from this many characters on (spaces at the ends do not count). */
export function worthSearching(text: string): boolean {
  return text.trim().length >= SUGGEST_MIN;
}

/** The next highlighted option for an arrow key: wraps round; -1 means none. Up from nothing goes to the last option. */
export function stepActive(current: number, step: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (current === -1) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

export interface LatestSearch {
  /** Asks for suggestions after a short pause; any earlier question that is still waiting or in flight is dropped. */
  ask(text: string): void;
  /** Drops whatever is waiting or in flight (for example when the box is left or the screen closes). */
  cancel(): void;
}

/**
 * Debounces and cancels: only the answer to the newest question is ever delivered, even if an older one arrives later.
 * A failure is reported as `onFail` and never thrown: suggestions are a help, typing and saving go on without them.
 */
export function latestSearch(
  run: (text: string, signal: AbortSignal) => Promise<Suggestion[]>,
  handlers: { onStart?: () => void; onAnswer: (text: string, items: Suggestion[]) => void; onFail: (text: string) => void },
  delay = SUGGEST_DELAY_MS,
): LatestSearch {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let turn = 0;

  const cancel = () => {
    turn++;
    if (timer) clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    controller = undefined;
  };

  return {
    cancel,
    ask(text) {
      cancel();
      const mine = turn;
      const q = text.trim();
      if (!worthSearching(q)) return;
      handlers.onStart?.();
      timer = setTimeout(() => {
        const c = new AbortController();
        controller = c;
        run(q, c.signal).then(
          (items) => {
            if (mine === turn && !c.signal.aborted) handlers.onAnswer(q, items);
          },
          () => {
            if (mine === turn && !c.signal.aborted) handlers.onFail(q);
          },
        );
      }, delay);
    },
  };
}

/** Runs of `text` that match a word of `query`, ignoring case, accents and dots (so the match can be shown in bold). */
export function matchParts(text: string, query: string): { text: string; hit: boolean }[] {
  const words = fold(query).split(/\s+/).filter((w) => w.length >= 2);
  if (text === "") return [];
  if (words.length === 0) return [{ text, hit: false }];
  const folded = fold(text);
  const marks = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + 1)) {
      if (i === 0 || !/[a-z0-9]/.test(folded[i - 1]!)) for (let k = i; k < i + w.length; k++) marks[k] = true;
    }
  }
  const parts: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1];
    if (last && last.hit === marks[i]) last.text += text[i];
    else parts.push({ text: text[i]!, hit: marks[i]! });
  }
  return parts;
}

function fold(s: string): string {
  // One code unit in, one out, so positions in the folded text are positions in the original.
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const lower = (s[i]!.normalize("NFD")[0] ?? s[i]!).toLowerCase();
    out += lower.length === 1 ? lower : s[i]!;
  }
  return out;
}
