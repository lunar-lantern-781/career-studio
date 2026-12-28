/**
 * Finds the texts a person can be shown after something fails, in the web source and the server source, so a test can refuse the
 * vague ones ("invalid", "Unknown template.", a header name). Source scanning is deliberately simple: it reads the places where a
 * text is handed to the screen (setProblem, announce, errors.x = ...) and the server's exception and validation constructors.
 */

export interface FoundText {
  file: string;
  line: number;
  text: string;
}

const STRING = String.raw`(?:"((?:[^"\\\n]|\\.)*)"|` + "`((?:[^`\\\\$]|\\\\.|\\$(?!\\{))*)`)";

/** Every literal handed to one of these (a screen setter or a thrown ApiError) is a text a person may read. */
const WEB_SINKS = [
  new RegExp(String.raw`\b(?:setProblem|setFormError|setResumeError|setRemoveError|setDeleteProblem|setPrepProblem|setOpenProblem|setToast)\(\s*(?:\{[^}]*text:\s*)?` + STRING, "g"),
  new RegExp(String.raw`\bannounce\(\s*` + STRING, "g"),
  new RegExp(String.raw`\berrors?(?:\.\w+|\[[^\]]+\])\s*(?:\?\?)?=\s*` + STRING, "g"),
  new RegExp(String.raw`\b(?:return|:)\s+` + STRING + String.raw`\s*;?\s*$`, "gm"), // limited to files that validate; see WEB_VALIDATORS
  new RegExp(String.raw`\bnew (?:NetworkError|ApiError)\(\s*(?:[^,()]+,\s*){0,2}` + STRING, "g"),
];

/** Files whose every `return "..."` is a message for a box (the validators). */
const WEB_VALIDATORS = /(?:^|\/)lib\/(?:account|profile|profileRecords|jobs|jobSearch|portfolio|replySend|mail|prep|reply|library)\.ts$/;

const lineOf = (source: string, index: number) => source.slice(0, index).split("\n").length;

export function webTexts(file: string, source: string): FoundText[] {
  const out: FoundText[] = [];
  WEB_SINKS.forEach((pattern, n) => {
    if (n === 3 && !WEB_VALIDATORS.test(file)) return;
    for (const m of source.matchAll(pattern)) {
      const text = m[1] ?? m[2];
      // A single word is a code ("invalid"), not a sentence.
      if (text && /\s/.test(text)) out.push({ file, line: lineOf(source, m.index ?? 0), text });
    }
  });
  return out;
}

const CS_STRING = String.raw`\$?"((?:[^"\\\n]|\\.)*)"`;
const SERVER_SINKS = [
  new RegExp(String.raw`ValidationFailedException\.For\(\s*[^,]+,\s*` + CS_STRING, "g"),
  new RegExp(String.raw`\b[eE]rrors\.Add\(\s*[^,]+,\s*` + CS_STRING, "g"),
  new RegExp(String.raw`\b[eE]rrors\[[^\]]+\]\s*=\s*` + CS_STRING, "g"),
  new RegExp(String.raw`new (?:StateConflictException|BadRequestException|AccountException|UpstreamFailedException)\(\s*[^,]+,\s*(?:[^,"]+,\s*)?` + CS_STRING, "g"),
  new RegExp(String.raw`new (?:AiUnavailableException|UnreadableFileException|UnsupportedFileException|StaleETagException)\(\s*` + CS_STRING, "g"),
];
/** The answer to a missing thing is "{what} was not found." (Errors.cs). */
const NOT_FOUND = new RegExp(String.raw`new NotFoundException\(\s*` + CS_STRING, "g");
/** Sentences written straight into the HTTP layer (the framework's 400, 413, 401, 429, 500 and the client-header check). */
const HTTP_LAYER = /CareerStudio\.Api[\\/](?:Http[\\/]|Program\.cs)/;
const HTTP_SENTENCE = /\$?"((?:[^"\\\n]*\s){2}[^"\\\n]*\.)"/g;

export function serverTexts(file: string, source: string): FoundText[] {
  const out: FoundText[] = [];
  for (const pattern of SERVER_SINKS)
    for (const m of source.matchAll(pattern)) if (m[1]) out.push({ file, line: lineOf(source, m.index ?? 0), text: m[1] });
  for (const m of source.matchAll(NOT_FOUND)) if (m[1]) out.push({ file, line: lineOf(source, m.index ?? 0), text: `${m[1]} was not found.` });
  if (HTTP_LAYER.test(file.replace(/\\/g, "/"))) for (const m of source.matchAll(HTTP_SENTENCE)) if (m[1]) out.push({ file, line: lineOf(source, m.index ?? 0), text: m[1] });
  return out;
}

/** What makes a text vague or developer talk. Each has a reason a person can read. */
export const RULES: { name: string; test: RegExp }[] = [
  { name: "the word invalid", test: /\binvalid\b/i },
  { name: "failed to", test: /\bfailed to\b/i },
  { name: "oops", test: /\boops\b/i },
  { name: "an em dash", test: /\u2014/ },
  { name: "developer words (header, JSON, ETag, token, body and parameters)", test: /\b(?:header|JSON|ETag|If-Match|token|parameters)\b/i },
  { name: "Unknown with nothing to do", test: /^Unknown\b/ },
  { name: "the generic fallback", test: /^(?:One or more values|Something went wrong)\b/i },
  { name: "a name only the developers use (say job, send, page, or what the person calls it)", test: /^(?:Position|Requirement|Send|Page|Base resume) was not found\./ },
  { name: "Try again later with no time", test: /\bagain later\b/i },
  { name: "only Try again", test: /^(?:Try again|Error|Failed)\.?$/i },
];

export const problemsWith = (text: string): string[] => RULES.filter((r) => r.test.test(text)).map((r) => r.name);
