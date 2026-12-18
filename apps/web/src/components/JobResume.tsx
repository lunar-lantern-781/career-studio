"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { api, describeError } from "@/lib/api";
import { JOB_RESUME_LIMITS, PAGE_CHOICES, jobResumeStatus, pageChoiceLabel, pageTargetNote, samePagesLabel, type Position, type ResumeChoice } from "@/lib/jobs";
import { checkResumeFile } from "@/lib/profile";
import { JobExperiences } from "./JobExperiences";

/**
 * Which resume a job is tailored from: the profile's base resume, or one uploaded for this job only.
 * Uploading reads the file with the AI reader (so its text goes to OpenAI), saves it as a resume of its own
 * and keeps the file, so tailored copies have its formatting. The profile's base resume is never changed here.
 */
export function JobResume({
  position,
  onChange,
  announce,
  uploadFailed = false,
}: {
  position: Position;
  onChange: (position: Position) => void;
  announce: (message: string) => void;
  /** The upload chosen while adding the job did not work; say so and offer it again. */
  uploadFailed?: boolean;
}) {
  const resume = position.baseResume ?? null;
  const [choice, setChoice] = useState<ResumeChoice>(resume?.forThisJob || uploadFailed ? "upload" : "base");
  const [busy, setBusy] = useState<"" | "upload" | "clear" | "pages">("");
  const [problem, setProblem] = useState<string | null>(
    uploadFailed && !resume?.forThisJob ? "The resume you chose when adding this job could not be used. Upload it again here, or use your base resume." : null,
  );
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const upload = async (file: File | undefined) => {
    if (!file || busy) return;
    const invalid = checkResumeFile(file, JOB_RESUME_LIMITS);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setBusy("upload");
    setProblem(null);
    announce("Reading the resume. This can take up to a minute.");
    try {
      const r = await api.uploadJobResume(position.id, file);
      onChange(r.data);
      announce("The uploaded resume will be used for this job.");
    } catch (e) {
      const message = describeError(e);
      setProblem(`The resume could not be used. ${message}`);
      announce(`The resume could not be used. ${message}`);
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  };

  const setPages = async (value: string) => {
    if (busy) return;
    setBusy("pages");
    setProblem(null);
    try {
      const r = await api.setPageTarget(position.id, value === "" ? null : Number(value));
      onChange(r.data);
      announce("The number of pages was changed. Propose changes again to use it.");
    } catch (e) {
      setProblem(`Not changed. ${describeError(e)}`);
    } finally {
      setBusy("");
    }
  };

  const choose = async (next: ResumeChoice) => {
    if (busy) return;
    setChoice(next);
    setProblem(null);
    if (next === "base" && resume?.forThisJob) {
      setBusy("clear");
      try {
        const r = await api.clearJobResume(position.id);
        onChange(r.data);
        announce("Your base resume will be used for this job.");
      } catch (e) {
        setChoice("upload");
        setProblem(`Not changed. ${describeError(e)}`);
      } finally {
        setBusy("");
      }
    }
  };

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>Resume for this job</h2>
      <p>
        {jobResumeStatus(resume)}{" "}
        {resume ? <Link href={`/me/resumes/${resume.id}/edit`}>{resume.name}</Link> : <Link href="/me/profile">Go to your profile</Link>}
      </p>
      <fieldset className="choice-group" disabled={busy !== ""}>
        <legend>Tailor from</legend>
        <label className="choice">
          <input type="radio" name={`${id}-choice`} checked={choice === "base"} onChange={() => choose("base")} />
          <span>My base resume</span>
        </label>
        <label className="choice">
          <input type="radio" name={`${id}-choice`} checked={choice === "upload"} onChange={() => choose("upload")} />
          <span>A resume I upload for this job</span>
        </label>
      </fieldset>
      {choice === "upload" && (
        <div className="field">
          <label htmlFor={`${id}-file`}>{resume?.forThisJob ? "Upload a different resume" : "Resume file"}</label>
          <input
            ref={input}
            id={`${id}-file`}
            type="file"
            accept={JOB_RESUME_LIMITS.accepted.join(",")}
            disabled={busy !== ""}
            aria-describedby={`${id}-hint`}
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <span id={`${id}-hint`} className="hint">
            Word (.docx) or PDF, up to 5 MB. It is read by the AI reader, so its text is sent to OpenAI. It is used for this job only and
            saved in your resumes; a Word file keeps its formatting in the Word download when every change can be placed in it, otherwise a clean, ATS-friendly layout is used.
          </span>
        </div>
      )}
      <div className="field inline">
        <label htmlFor={`${id}-pages`}>Length of the tailored resume</label>
        <select
          id={`${id}-pages`}
          className="select"
          value={position.pageTarget ?? ""}
          disabled={busy !== ""}
          aria-describedby={`${id}-pages-hint`}
          onChange={(e) => setPages(e.target.value)}
        >
          <option value="">{samePagesLabel(resume)}</option>
          {PAGE_CHOICES.map((n) => (
            <option key={n} value={n}>
              {pageChoiceLabel(n)}
            </option>
          ))}
        </select>
        <span id={`${id}-pages-hint`} className="hint">
          {pageTargetNote(position.pageTarget, resume)}
        </span>
      </div>
      <JobExperiences
        experiences={position.experiences ?? []}
        announce={announce}
        save={async (next) => {
          onChange((await api.setExperiences(position.id, next)).data);
        }}
      />
      {busy === "upload" && (
        <p className="hint" role="status">
          Reading the resume… this can take up to a minute.
        </p>
      )}
      {problem && (
        <p className="field-msg error" role="alert">
          <span className="tag">Error:</span> {problem}
        </p>
      )}
    </section>
  );
}
