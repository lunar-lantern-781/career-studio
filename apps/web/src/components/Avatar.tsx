/** The pastel a tile uses. Each keeps one meaning: peach where you are, mint have it, sky information, butter waits for you. */
export type AvatarTone = "peach" | "mint" | "sky" | "butter" | "plain";

/** Up to two initials from a name or company. Empty names give "?". */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "").split(/[\s,._-]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length === 0) return "?";
  const first = (w: string) => Array.from(w.replace(/^[^\p{L}\p{N}]+/u, ""))[0] ?? "";
  const picked = words.length === 1 ? Array.from(words[0]!.replace(/^[^\p{L}\p{N}]+/u, "")).slice(0, 2).join("") : first(words[0]!) + first(words[1]!);
  return picked.toUpperCase() || "?";
}

/**
 * Initials in a pastel tile. Decorative: the name always sits next to it as text, so it has no accessible name of
 * its own. `round` is for people, the rounded square for companies and jobs.
 */
export function Avatar({ name, tone = "plain", round = false, large = false }: { name: string | null | undefined; tone?: AvatarTone; round?: boolean; large?: boolean }) {
  return (
    <span className={`avatar tone-${tone}${round ? " is-round" : ""}${large ? " is-large" : ""}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
