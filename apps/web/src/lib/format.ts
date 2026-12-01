/** "Updated today" style label for list rows. `now` is injectable for tests. */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function pages(count: number | null | undefined): string {
  if (!count) return "";
  return count === 1 ? "1 page" : `${count} pages`;
}

/** Stored YYYY-MM → "Mar 2024" (matches the server-side renderer). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function displayMonth(stored: string | undefined): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(stored ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
}
