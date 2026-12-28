"use client";

import type { ReactNode } from "react";
import { relativeDay } from "@/lib/format";
import type { Position, Tailoring } from "@/lib/jobs";

type Row = { key: string; text: string; detail?: string; state: "done" | "now" | "later" };

/** What happened to this job, from dates the app holds (the person's own words for applied, interview and offer; nothing is made up). */
function rowsFor(position: Position, tailoring: Tailoring | null | undefined, fromEmail: string | null): Row[] {
  const t = position.track;
  const rows: Row[] = [{ key: "found", text: fromEmail ?? "Added to your list", detail: relativeDay(position.createdAt), state: "done" }];
  const made = tailoring?.status === "applied" && tailoring.tailoredResume;
  rows.push(made ? { key: "tailored", text: "Resume tailored", detail: relativeDay(tailoring!.createdAt), state: "done" } : { key: "tailored", text: "Tailor your resume", state: t?.pipeline === "saved" ? "now" : "later" });
  const stage = position.stage ?? "saved";
  const went = (s: string) => ["applied", "interviewing", "offer"].indexOf(stage) >= ["applied", "interviewing", "offer"].indexOf(s) && stage !== "saved" && stage !== "closed";
  rows.push(went("applied") ? { key: "applied", text: "You applied", detail: t?.appliedAt ? relativeDay(t.appliedAt) : "date not given", state: "done" } : { key: "applied", text: "Apply on their site", state: made ? "now" : "later" });
  if (t?.interviewAt || stage === "interviewing" || stage === "offer") rows.push({ key: "interview", text: "Interview", detail: t?.interviewAt ? relativeDay(t.interviewAt) : "date not given", state: stage === "interviewing" ? "now" : "done" });
  if (stage === "offer") rows.push({ key: "offer", text: "Offer", detail: t?.offerAt ? relativeDay(t.offerAt) : undefined, state: "now" });
  if (t?.closedAt || stage === "closed") rows.push({ key: "closed", text: "Not going ahead", detail: t?.closedAt ? relativeDay(t.closedAt) : undefined, state: "now" });
  return rows;
}

/** The side column beside the tabs on a wide screen: where it stands, in the dates the person knows, jobs like this one (Sprint 05, story 4), and a way to the people. */
export function JobSide({ position, tailoring, fromEmail, onPeople, similar }: { position: Position; tailoring: Tailoring | null | undefined; fromEmail: string | null; onPeople?: () => void; similar?: ReactNode }) {
  const rows = rowsFor(position, tailoring, fromEmail);
  return (
    <aside className="job-side" aria-label="About this job">
      <section className="card">
        <h2>Where it stands</h2>
        <ol className="timeline">
          {rows.map((r) => (
            <li key={r.key} className={r.state === "later" ? "later" : r.state === "now" ? "now" : undefined}>
              <div>
                {r.text}
                {r.detail && <p className="d">{r.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>
      {similar}
      {onPeople && (
        <section className="card is-row">
          <div className="card-h">
            <h2>People</h2>
          </div>
          <p className="small muted">Who hires for this team: look them up, keep them, write to them after you apply.</p>
          <button type="button" className="btn btn-sm row-main" onClick={onPeople} data-testid="side-people">
            Find recruiters
          </button>
        </section>
      )}
    </aside>
  );
}
