import type { CodeScene } from "../course";

/** A step's picture for a C# program. */
export const cs = (code: string, rest: Omit<CodeScene, "code" | "language"> = {}): CodeScene => ({ code, language: "C#", ...rest });
