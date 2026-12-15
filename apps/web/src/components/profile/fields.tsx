"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { MONTH_OPTIONS, RECORD_LIMITS, type MonthParts } from "@/lib/profileRecords";
import { cleanName } from "@/lib/profile";

/** The message under a field. The field itself carries aria-invalid and points here with aria-describedby. */
export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <span id={id} className="field-msg error">
      <span className="tag">Error:</span> {children}
    </span>
  );
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  maxLength?: number;
  rows?: number;
  inputMode?: "text" | "url" | "numeric";
  autoComplete?: string;
  placeholder?: string;
  testId?: string;
}

/** A labelled text box (or a text area when `rows` is given) with its hint and error. */
export function TextField({ id, label, value, onChange, error, hint, optional, maxLength, rows, inputMode, autoComplete = "off", placeholder, testId }: TextFieldProps) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    value,
    maxLength,
    placeholder,
    autoComplete,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": describedBy,
    "data-testid": testId,
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      {rows ? (
        <textarea {...common} className="textarea" rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} className="input" inputMode={inputMode} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && !error && (
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  error?: string;
  optional?: boolean;
  hint?: string;
}

export function SelectField({ id, label, value, onChange, options, placeholder, error, optional, hint }: SelectFieldProps) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      <select id={id} className="select" value={value} aria-required={optional ? undefined : true} aria-invalid={error ? true : undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && !error && (
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

interface MonthFieldProps {
  id: string;
  legend: string;
  value: MonthParts;
  onChange: (value: MonthParts) => void;
  error?: string;
  optional?: boolean;
  disabled?: boolean;
}

/** A month and a year: works the same in every browser (the month input type is not in desktop Safari). The month box takes the id so an error can focus it. */
export function MonthField({ id, legend, value, onChange, error, optional, disabled }: MonthFieldProps) {
  const invalid = error ? (true as const) : undefined;
  return (
    <fieldset className="plain month-field" disabled={disabled} aria-describedby={error ? `${id}-error` : undefined}>
      <legend>
        {legend} {optional && <span className="optional">(optional)</span>}
      </legend>
      <div className="month-inputs">
        <select id={id} className="select" aria-label={`${legend} month`} aria-invalid={invalid} value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })}>
          <option value="">Month</option>
          {MONTH_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <input
          className="input"
          aria-label={`${legend} year`}
          aria-invalid={invalid}
          inputMode="numeric"
          maxLength={4}
          placeholder="Year"
          autoComplete="off"
          value={value.year}
          onChange={(e) => onChange({ ...value, year: e.target.value.replace(/\D/g, "") })}
        />
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </fieldset>
  );
}

/** A start and end row with the "I work here now" tick. The end is switched off while the tick is on. */
export function DateRange({
  idp,
  start,
  end,
  current,
  onChange,
  errors,
  currentLabel,
}: {
  idp: string;
  start: MonthParts;
  end: MonthParts;
  current: boolean;
  onChange: (patch: { start?: MonthParts; end?: MonthParts; current?: boolean }) => void;
  errors: Record<string, string>;
  currentLabel: string;
}) {
  return (
    <div className="prof-dates">
      <MonthField id={`${idp}-start`} legend="Start" value={start} error={errors.start} onChange={(v) => onChange({ start: v })} />
      <MonthField id={`${idp}-end`} legend="End" value={end} error={errors.end} disabled={current} onChange={(v) => onChange({ end: v })} />
      <label className="check prof-current">
        <input type="checkbox" checked={current} onChange={(e) => onChange({ current: e.target.checked })} />
        <span>{currentLabel}</span>
      </label>
    </div>
  );
}

/** A part of a form kept behind a disclosure so the first step stays short. Opens by itself when a field inside has an error. */
export function MoreDetails({ summary, forceOpen, defaultOpen, children }: { summary: string; forceOpen?: boolean; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen]);
  return (
    <details className="prof-more" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{summary}</summary>
      <div className="prof-more-body">{children}</div>
    </details>
  );
}

const SUGGESTIONS = 8;

interface SkillPickerProps {
  id: string;
  /** Names chosen for this record. */
  value: string[];
  onChange: (names: string[]) => void;
  /** Every skill the profile has (saved or being edited). */
  known: string[];
  error?: string;
  label?: string;
}

/**
 * Choose the skills used in one job or project: pick from the profile's skills or add a new one. A new one starts at
 * intermediate and also appears on the Skills tab. Enter adds what is typed instead of submitting the form.
 */
export function SkillPicker({ id, value, onChange, known, error, label = "Skills used" }: SkillPickerProps) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const typed = cleanName(query);
  const chosen = new Set(value.map((v) => cleanName(v).toLowerCase()));
  const canonical = known.find((k) => cleanName(k).toLowerCase() === typed.toLowerCase());
  const options = known
    .filter((k) => !chosen.has(cleanName(k).toLowerCase()) && (typed === "" || k.toLowerCase().includes(typed.toLowerCase())))
    .slice(0, SUGGESTIONS);
  const isNew = typed !== "" && !canonical;
  const already = typed !== "" && chosen.has(typed.toLowerCase());

  const add = (name: string) => {
    const clean = cleanName(name);
    if (!clean || chosen.has(clean.toLowerCase())) return;
    onChange([...value, clean]);
    setQuery("");
  };
  const submit = () => {
    if (typed && !already) add(canonical ?? typed);
  };

  return (
    <div className="field prof-skills" role="group" aria-labelledby={`${uid}-label`} data-testid="skill-picker">
      <span id={`${uid}-label`} className="label-text">
        {label} <span className="optional">(optional)</span>
      </span>
      {value.length > 0 && (
        <ul className="prof-picked" aria-label={`${label}, chosen`}>
          {value.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <button type="button" className="prof-picked-x" aria-label={`Remove ${name}`} onClick={() => onChange(value.filter((v) => v !== name))}>
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="prof-skill-add">
        <input
          id={id}
          className="input"
          aria-label={`Add a skill to ${label.toLowerCase()}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${uid}-hint${error ? ` ${id}-error` : ""}`}
          placeholder="Type a skill"
          maxLength={RECORD_LIMITS.skillName}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button type="button" className="btn" disabled={!typed || already} onClick={submit}>
          Add skill
        </button>
      </div>
      <span id={`${uid}-hint`} className="hint">
        {isNew ? `“${typed}” is not in your skills yet. Adding it puts it on your Skills tab at intermediate.` : already ? `“${typed}” is already chosen.` : "Choose from your skills, or type a new one."}
      </span>
      {options.length > 0 && (
        <ul className="prof-skill-options" aria-label="From your skills">
          {options.map((name) => (
            <li key={name}>
              <button type="button" className="chip" onClick={() => add(name)}>
                <span aria-hidden="true">+</span> {name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

/** The client of a job: a quiet "+ Add client" until there is one (already open when it has a value, or has an error). */
export function ClientField({ id, value, error, onChange }: { id: string; value: string; error?: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(value !== "");
  if (!open && !value && !error)
    return (
      <button type="button" className="link-btn prof-add-client" onClick={() => setOpen(true)} data-testid="add-client">
        + Add client
      </button>
    );
  return (
    <TextField
      id={id}
      label="Client"
      optional
      value={value}
      maxLength={RECORD_LIMITS.line}
      error={error}
      hint="The company you were placed at, if you worked through an agency or consultancy"
      onChange={onChange}
    />
  );
}
