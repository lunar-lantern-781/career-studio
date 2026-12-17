"use client";

import { useId, useState, type ReactNode } from "react";
import { FillFromResume } from "./FillFromResume";
import { MoreDetails } from "./fields";
import type { RecordsContext } from "./RecordSection";

/**
 * One card for both ways of reading a resume: the saved one first (no AI), then "or upload another" as a link. Upload is offered
 * only while editing the profile, because its details and skills go into the form. `upload` draws the file form and its review.
 */
export function FillCard({ ctx, startToken, editing, upload }: { ctx: RecordsContext; startToken: number; editing: boolean; upload: (showUpload: boolean) => ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const base = ctx.profile.baseResume;
  return (
    <section className="card" aria-labelledby={`${id}-h`} data-testid="fill-card">
      <h2 id={`${id}-h`}>Fill from a resume</h2>
      {base && <FillFromResume ctx={ctx} startToken={startToken} bare />}
      {editing && base && !open && (
        <p>
          <button type="button" className="link-btn" onClick={() => setOpen(true)} data-testid="upload-another">
            or upload another resume
          </button>
        </p>
      )}
      {editing && upload(!base || open)}
      {!editing && !base && <p className="muted">Choose Edit profile to upload your resume.</p>}
      <MoreDetails summary="What is kept?">
        <p className="hint">
          Your saved entries are kept and nothing is deleted. A changed entry is replaced only for the fields you tick, and skills are only added. An uploaded
          file is kept only if you save it as your base resume.
        </p>
      </MoreDetails>
    </section>
  );
}
