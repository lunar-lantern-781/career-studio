"use client";

import { useMemo, useState } from "react";
import {
  CERTIFICATION_FIELD_ORDER,
  EDUCATION_FIELD_ORDER,
  EXPERIENCE_FIELD_ORDER,
  PROJECT_FIELD_ORDER,
  PROJECT_KINDS,
  RECORD_LIMITS,
  blankCertification,
  blankEducation,
  blankExperience,
  blankProject,
  certificationForm,
  educationForm,
  experienceForm,
  isExpired,
  monthLabel,
  newestByDate,
  newestFirst,
  projectForm,
  projectKindLabel,
  rangeLabel,
  toSaveCertification,
  toSaveEducation,
  toSaveExperience,
  toSaveProject,
  validateCertification,
  validateEducation,
  validateExperience,
  validateProject,
  type CertificationForm,
  type EducationForm,
  type ExperienceForm,
  type ProjectForm,
} from "@/lib/profileRecords";
import type { CertificationDto, EducationDto, ExperienceDto, ProjectDto } from "@/lib/profile";
import { api } from "@/lib/api";
import { Segmented } from "../Tabs";
import { SuggestField } from "../SuggestField";
import { ClientField, DateRange, MonthField, MoreDetails, SelectField, SkillPicker, TextField } from "./fields";
import { RecordSection, type RecordsContext } from "./RecordSection";

const skillLine = (skills: { name: string }[]) =>
  skills.length === 0 ? "" : `Skills: ${skills.slice(0, 4).map((s) => s.name).join(", ")}${skills.length > 4 ? ` +${skills.length - 4} more` : ""}`;

/** Experience: every job, newest first. */
export function ExperienceTab({ ctx }: { ctx: RecordsContext }) {
  const items = useMemo(() => newestFirst(ctx.profile.experience ?? []), [ctx.profile.experience]);
  return (
    <RecordSection<ExperienceDto, ExperienceForm>
      ctx={ctx}
      section="experience"
      name="experience"
      noun="job"
      heading="Experience"
      addLabel="Add experience"
      listLabel="Jobs"
      empty={{ title: "No jobs yet", text: "Add the jobs you have held and the skills you used in each. Your skills then show where you used them." }}
      tone="peach"
      items={items}
      avatarOf={(e) => e.employer}
      rowOf={(e) => ({
        title: `${e.title}, ${e.employer}`,
        detail: [rangeLabel(e.start, e.end, e.current), e.client ? `Client: ${e.client}` : ""].filter(Boolean).join(" · "),
        note: skillLine(e.skills),
      })}
      blank={blankExperience}
      fromItem={experienceForm}
      validate={(f) => validateExperience(f, ctx.today)}
      toBody={toSaveExperience}
      fieldOrder={EXPERIENCE_FIELD_ORDER}
      detailFields={["location", "bullets", "skills"]}
      warnSkills
      render={({ form, set, errors, idp, detailsError, isNew }) => (
        <>
          <div className="prof-fields">
            <TextField id={`${idp}-employer`} label="Employer" value={form.employer} maxLength={RECORD_LIMITS.line} error={errors.employer} onChange={(employer) => set({ employer })} autoComplete="organization" />
            <TextField id={`${idp}-title`} label="Job title" value={form.title} maxLength={RECORD_LIMITS.line} error={errors.title} onChange={(title) => set({ title })} autoComplete="organization-title" />
          </div>
          <DateRange
            idp={idp}
            start={form.start}
            end={form.end}
            current={form.current}
            errors={errors}
            currentLabel="I work here now"
            onChange={(patch) => set(patch as Partial<ExperienceForm>)}
          />
          <ClientField
            id={`${idp}-client`}
            value={form.client}
            error={errors.client}
            onChange={(client) => set({ client })}
          />
          <MoreDetails summary="Details: location, what you did, skills used" forceOpen={detailsError} defaultOpen={!isNew && (form.bullets !== "" || form.skills.length > 0 || form.location !== "")}>
            <TextField id={`${idp}-location`} label="Location" optional value={form.location} maxLength={RECORD_LIMITS.line} error={errors.location} onChange={(location) => set({ location })} />
            <TextField
              id={`${idp}-bullets`}
              label="What you did"
              optional
              rows={5}
              value={form.bullets}
              error={errors.bullets}
              hint="One point per line. Plain text only."
              onChange={(bullets) => set({ bullets })}
            />
            <SkillPicker id={`${idp}-skills`} value={form.skills} known={ctx.skillNames} error={errors.skills} onChange={(skills) => set({ skills })} />
          </MoreDetails>
        </>
      )}
    />
  );
}

/** Projects: freelance, personal, academic and open source work, newest first. */
export function ProjectsTab({ ctx }: { ctx: RecordsContext }) {
  const items = useMemo(() => newestFirst(ctx.profile.projects ?? []), [ctx.profile.projects]);
  const jobs = useMemo(() => newestFirst(ctx.profile.experience ?? []), [ctx.profile.experience]);
  return (
    <RecordSection<ProjectDto, ProjectForm>
      ctx={ctx}
      section="projects"
      name="projects"
      noun="project"
      heading="Projects"
      addLabel="Add project"
      listLabel="Projects"
      empty={{ title: "No projects yet", text: "Freelance, personal, school and open-source work counts too. Add one with a link and the skills you used." }}
      tone="sky"
      items={items}
      avatarOf={(x) => x.title}
      rowOf={(x) => ({
        title: x.title,
        detail: [projectKindLabel(x.kind), rangeLabel(x.start, x.end, x.current), x.client ? `Client: ${x.client}` : ""].filter(Boolean).join(" · "),
        note: skillLine(x.skills),
      })}
      blank={blankProject}
      fromItem={projectForm}
      validate={(f) => validateProject(f, ctx.today)}
      toBody={toSaveProject}
      fieldOrder={PROJECT_FIELD_ORDER}
      detailFields={["client", "liveUrl", "role", "experienceId", "description", "skills"]}
      warnSkills
      render={({ form, set, errors, idp, detailsError, isNew }) => (
        <>
          <div className="prof-fields">
            <TextField id={`${idp}-title`} label="Project name" value={form.title} maxLength={RECORD_LIMITS.line} error={errors.title} onChange={(title) => set({ title })} />
            <SelectField id={`${idp}-kind`} label="Type" value={form.kind} options={PROJECT_KINDS} error={errors.kind} onChange={(kind) => set({ kind: kind as ProjectForm["kind"] })} />
          </div>
          <TextField
            id={`${idp}-repositoryUrl`}
            label="Repository link"
            optional
            inputMode="url"
            placeholder="github.com/you/project"
            value={form.repositoryUrl}
            error={errors.repositoryUrl}
            onChange={(repositoryUrl) => set({ repositoryUrl })}
          />
          <DateRange idp={idp} start={form.start} end={form.end} current={form.current} errors={errors} currentLabel="Ongoing" onChange={(patch) => set(patch as Partial<ProjectForm>)} />
          <MoreDetails summary="Details: client, live link, role, skills used" forceOpen={detailsError} defaultOpen={!isNew && (form.client !== "" || form.skills.length > 0 || form.description !== "")}>
            <TextField
              id={`${idp}-client`}
              label="Client"
              optional
              value={form.client}
              maxLength={RECORD_LIMITS.line}
              error={errors.client}
              hint="Who the project was for, typed as you like. Nothing is looked up."
              onChange={(client) => set({ client })}
            />
            <TextField id={`${idp}-liveUrl`} label="Live link" optional inputMode="url" placeholder="your-project.com" value={form.liveUrl} error={errors.liveUrl} onChange={(liveUrl) => set({ liveUrl })} />
            <TextField id={`${idp}-role`} label="Your role" optional value={form.role} maxLength={RECORD_LIMITS.line} error={errors.role} onChange={(role) => set({ role })} />
            {jobs.length > 0 && (
              <SelectField
                id={`${idp}-experienceId`}
                label="Done while working at"
                optional
                value={form.experienceId}
                placeholder="Not tied to a job"
                options={jobs.map((j) => ({ value: j.id, label: `${j.title}, ${j.employer}` }))}
                onChange={(experienceId) => set({ experienceId })}
              />
            )}
            <TextField id={`${idp}-description`} label="Description" optional rows={4} value={form.description} error={errors.description} hint="Plain text only." onChange={(description) => set({ description })} />
            <SkillPicker id={`${idp}-skills`} value={form.skills} known={ctx.skillNames} error={errors.skills} onChange={(skills) => set({ skills })} />
          </MoreDetails>
        </>
      )}
    />
  );
}

// Suggestions only: a failed request is "no suggestions" (SuggestField), never an error on the form.
const searchInstitutions = (text: string, signal: AbortSignal) => api.searchInstitutions(text, signal).then((r) => r.data.items);
const searchDegrees = (text: string, signal: AbortSignal) => api.searchDegrees(text, signal).then((r) => r.data.items);
const searchFields = (text: string, signal: AbortSignal) => api.searchFieldsOfStudy(text, signal).then((r) => r.data.items);

/** Education and certifications: two columns on a wide screen, a switch on a phone. Never stacked on one long page. */
export function EducationTab({ ctx }: { ctx: RecordsContext }) {
  const [which, setWhich] = useState<"education" | "certifications">("education");
  const education = useMemo(() => newestByDate(ctx.profile.education ?? [], (e) => e.graduation ?? e.start), [ctx.profile.education]);
  const certifications = useMemo(() => newestByDate(ctx.profile.certifications ?? [], (c) => c.earned), [ctx.profile.certifications]);
  return (
    <div className="prof-cols" data-show={which}>
      <Segmented
        className="prof-switch"
        label="Show education or certifications"
        value={which}
        onChange={(id) => setWhich(id as typeof which)}
        options={[
          { id: "education", label: `Education (${education.length})` },
          { id: "certifications", label: `Certifications (${certifications.length})` },
        ]}
      />
      <div className="prof-col" data-col="education">
        <RecordSection<EducationDto, EducationForm>
          ctx={ctx}
          section="education"
          name="education"
          noun="education entry"
          heading="Education"
          headingLevel={3}
          addLabel="Add education"
          listLabel="Education"
          empty={{ title: "No education yet", text: "Add a school, college or course with the degree you earned." }}
          tone="mint"
          items={education}
          avatarOf={(e) => e.institution}
          rowOf={(e) => ({
            title: [e.degree, e.field].filter(Boolean).join(", ") || e.institution,
            detail: [e.degree || e.field ? e.institution : "", e.graduation ? `Graduated ${monthLabel(e.graduation)}` : "", e.honors ?? ""].filter(Boolean).join(" · "),
          })}
          blank={blankEducation}
          fromItem={educationForm}
          validate={validateEducation}
          toBody={toSaveEducation}
          fieldOrder={EDUCATION_FIELD_ORDER}
          detailFields={["start", "honors"]}
          render={({ form, set, errors, idp, detailsError, isNew }) => (
            <>
              <div className="prof-fields">
                <SuggestField id={`${idp}-institution`} label="Institution" noun="universities" search={searchInstitutions} value={form.institution} maxLength={RECORD_LIMITS.line} error={errors.institution} onChange={(institution) => set({ institution })} />
                <SuggestField id={`${idp}-degree`} label="Degree" noun="qualifications" search={searchDegrees} optional value={form.degree} maxLength={RECORD_LIMITS.line} error={errors.degree} onChange={(degree) => set({ degree })} />
                <SuggestField id={`${idp}-field`} label="Field of study" noun="fields of study" search={searchFields} optional value={form.field} maxLength={RECORD_LIMITS.line} error={errors.field} onChange={(field) => set({ field })} />
              </div>
              <MonthField id={`${idp}-graduation`} legend="Graduation" optional value={form.graduation} error={errors.graduation} onChange={(graduation) => set({ graduation })} />
              <MoreDetails summary="Details: start, honors" forceOpen={detailsError} defaultOpen={!isNew && (form.honors !== "" || form.start.year !== "")}>
                <MonthField id={`${idp}-start`} legend="Start" optional value={form.start} error={errors.start} onChange={(start) => set({ start })} />
                <TextField id={`${idp}-honors`} label="Honors" optional value={form.honors} maxLength={RECORD_LIMITS.honors} error={errors.honors} onChange={(honors) => set({ honors })} />
              </MoreDetails>
            </>
          )}
        />
        <p className="hint attribution" data-testid="education-credit">
          University suggestions use names from the{" "}
          <a href="https://ror.org" target="_blank" rel="noreferrer">
            Research Organization Registry (ROR)
          </a>
          , released under CC0, and country names from{" "}
          <a href="https://www.geonames.org" target="_blank" rel="noreferrer">
            GeoNames
          </a>
          , used under a{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            Creative Commons Attribution
          </a>{" "}
          licence. Career Studio has filtered the list.
        </p>
      </div>
      <div className="prof-col" data-col="certifications">
        <RecordSection<CertificationDto, CertificationForm>
          ctx={ctx}
          section="certifications"
          name="certifications"
          noun="certification"
          heading="Certifications"
          headingLevel={3}
          addLabel="Add certification"
          listLabel="Certifications"
          empty={{ title: "No certifications yet", text: "Add a certificate or license, with who issued it and when it expires." }}
          tone="butter"
          items={certifications}
          avatarOf={(c) => c.issuer ?? c.name}
          rowOf={(c) => ({
            title: c.name,
            flag: isExpired(c, ctx.today) ? `Expired ${monthLabel(c.expires)}` : undefined,
            detail: [c.issuer ?? "", c.earned ? `Earned ${monthLabel(c.earned)}` : "", c.expires && !isExpired(c, ctx.today) ? `Expires ${monthLabel(c.expires)}` : ""].filter(Boolean).join(" · "),
          })}
          blank={blankCertification}
          fromItem={certificationForm}
          validate={validateCertification}
          toBody={toSaveCertification}
          fieldOrder={CERTIFICATION_FIELD_ORDER}
          render={({ form, set, errors, idp }) => (
            <>
              <div className="prof-fields">
                <TextField id={`${idp}-name`} label="Name" value={form.name} maxLength={RECORD_LIMITS.line} error={errors.name} onChange={(name) => set({ name })} />
                <TextField id={`${idp}-issuer`} label="Issuer" optional value={form.issuer} maxLength={RECORD_LIMITS.line} error={errors.issuer} onChange={(issuer) => set({ issuer })} autoComplete="organization" />
              </div>
              <div className="prof-dates">
                <MonthField id={`${idp}-earned`} legend="Earned" optional value={form.earned} error={errors.earned} onChange={(earned) => set({ earned })} />
                <MonthField id={`${idp}-expires`} legend="Expires" optional value={form.expires} error={errors.expires} onChange={(expires) => set({ expires })} />
              </div>
              <TextField id={`${idp}-credentialUrl`} label="Credential link" optional inputMode="url" placeholder="credential.example.com/you" value={form.credentialUrl} error={errors.credentialUrl} onChange={(credentialUrl) => set({ credentialUrl })} />
            </>
          )}
        />
      </div>
    </div>
  );
}
