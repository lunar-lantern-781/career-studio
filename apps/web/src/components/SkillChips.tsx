"use client";

import { useState } from "react";

/** The quiet "+N more" / "Show fewer" button that reveals the skills a row had no room for. Its title lists them for hover. */
export function MoreSkills({ hidden, open, onToggle }: { hidden: string[]; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="chip-more" aria-expanded={open} title={open ? undefined : hidden.join(", ")} onClick={onToggle}>
      {open ? "Show fewer" : `+${hidden.length} more`}
      {!open && <span className="sr-only"> skills</span>}
    </button>
  );
}

/** Matched skills as chips: the first few, then a "+N more" that shows the rest in place. */
export function SkillChips({ skills, shown, labelledBy }: { skills: string[]; shown: number; labelledBy: string }) {
  const [open, setOpen] = useState(false);
  const hidden = skills.slice(shown);
  return (
    <ul className="find-skills" aria-labelledby={labelledBy}>
      {(open ? skills : skills.slice(0, shown)).map((skill) => (
        <li key={skill} className="find-skill">
          {skill}
        </li>
      ))}
      {hidden.length > 0 && (
        <li>
          <MoreSkills hidden={hidden} open={open} onToggle={() => setOpen((o) => !o)} />
        </li>
      )}
    </ul>
  );
}
