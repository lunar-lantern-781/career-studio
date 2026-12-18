import { api, describeError } from "./api";
import { invalidateNeeds } from "./needs";
import { POSITION_LIMITS, type PositionSummary } from "./jobs";
import { postingOf, savedJobFor, toHandoff, type JobListing } from "./jobSearch";

/** The person's jobs as they are now, so a click made before the page's own list arrived never makes a second job. Falls back to the list the page has. */
export async function freshSaved<T>(known: readonly T[]): Promise<readonly T[]> {
  try {
    return ((await api.listPositions()).data.items as unknown as T[]) ?? known;
  } catch {
    return known;
  }
}

/** What "Tailor my resume" on a listing came to: the job's page with its Tailor tab, or a message and the job if it was kept. */
export type TailorOutcome =
  | { kind: "go"; href: string }
  | { kind: "problem"; text: string; /** The job, when it was made even though no changes could be proposed. */ keptHref: string | null; needsProfile: boolean };

/**
 * One step from a listing to its tailored resume (Sprint 03, story 3): the job is made (or the one already kept for this posting is
 * used, never a second) and the changes are proposed in the same call, and the person lands on the job's Tailor tab. A job that
 * already has a tailored resume is simply opened. If no changes could be proposed the job stays, and the person stays on the listing.
 */
export async function tailorFromListing(job: JobListing, saved: readonly Pick<PositionSummary, "id" | "title" | "clientName" | "tailoredCount">[]): Promise<TailorOutcome> {
  const kept = savedJobFor(job, await freshSaved(saved));
  if (kept && (kept.tailoredCount ?? 0) > 0) return { kind: "go", href: `/jobs/${kept.id}#tailor` };
  const listing = toHandoff(job);
  if (listing.description.trim().length < POSITION_LIMITS.minDescription)
    return { kind: "problem", text: "This listing says too little to tailor a resume from. Paste its full description on My jobs.", keptHref: null, needsProfile: false };
  try {
    const r = await api.tailorFromListing({ title: listing.title.trim(), clientName: listing.clientName.trim() || null, description: listing.description.trim(), keywords: [], notes: null, ...postingOf(job), listingId: job.id });
    invalidateNeeds(); // a job was kept: the bar's count may have changed
    if (r.data.tailoring) return { kind: "go", href: `/jobs/${r.data.positionId}#tailor` };
    const err = r.data.tailoringError;
    return {
      kind: "problem",
      text: `The job is kept under My jobs, but no changes could be proposed. ${err?.message ?? ""}`.trim(),
      keptHref: `/jobs/${r.data.positionId}#tailor`,
      needsProfile: err?.code === "base_resume_missing",
    };
  } catch (e) {
    return { kind: "problem", text: `The resume could not be tailored. ${describeError(e)}`, keptHref: null, needsProfile: false };
  }
}
