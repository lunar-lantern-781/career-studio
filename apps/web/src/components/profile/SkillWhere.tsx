"use client";

import { useState } from "react";
import type { ProfileSkillDto } from "@/lib/profile";
import { skillYears, usedInPreview } from "@/lib/profileRecords";

/**
 * Under a skill: the years that follow from the dates of the jobs and projects that used it (typed figure beside), and where it
 * was used (the first two, then "+N more"). A skill tied to nothing says so and links to Experience.
 */
export function SkillWhere({ skill, onAddWhere }: { skill: ProfileSkillDto | undefined; onAddWhere: () => void }) {
  const [open, setOpen] = useState(false);
  if (!skill) return <div className="skill-used muted">Not saved yet. Years show once it is tied to a job or project.</div>;
  const uses = skill.usedIn ?? [];
  const years = skillYears(skill);
  const preview = usedInPreview(uses);
  const shown = open ? uses.map((u) => u.label) : preview.first;
  return (
    <div className="skill-used" data-testid="skill-used">
      <span className="skill-years" data-testid="skill-years">
        {years.text}
      </span>
      {uses.length > 0 ? (
        <span className="skill-where">
          <span className="skill-where-label">Used in:</span> {shown.join(" · ")}
          {preview.more > 0 && (
            <>
              {" "}
              <button type="button" className="chip-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {open ? "Show fewer" : `+${preview.more} more`}
                {!open && <span className="sr-only"> places it was used</span>}
              </button>
            </>
          )}
          {(skill.undatedUses ?? 0) > 0 && <span className="muted"> ({skill.undatedUses} without dates)</span>}
        </span>
      ) : (
        <span className="skill-where">
          Not yet tied to a job or project.{" "}
          <button type="button" className="link-btn" onClick={onAddWhere}>
            Add where used
          </button>
        </span>
      )}
    </div>
  );
}
