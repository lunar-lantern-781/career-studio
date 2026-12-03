import { entryHeading, shownSections } from "@/lib/resumeView";
import type { ResumeContent } from "@/lib/types";

/**
 * A resume as it reads: the contact line, then each visible section that has something in it, in the order the
 * resume's design gives (sections it does not list follow, as on the server). Used for the resume's own page,
 * the editor's preview and looking at an earlier version.
 */
export function ResumeSheet({ content, order, label = "Resume content", idPrefix = "sec" }: { content: ResumeContent; order?: readonly string[]; label?: string; idPrefix?: string }) {
  const { contact } = content;
  const position = new Map((order ?? []).map((id, index) => [id, index]));
  const sections = shownSections(content)
    .map((section, index) => ({ section, at: position.get(section.id) ?? (order?.length ?? 0) + index }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.section);
  const contactLine = [contact.email, contact.phone, contact.location, contact.linkedin, contact.portfolio].filter((v) => v && v.trim());

  return (
    <article className="card resume-sheet" aria-label={label}>
      {(contact.fullName || contactLine.length > 0) && (
        <header className="resume-contact">
          {contact.fullName && <p className="resume-name">{contact.fullName}</p>}
          {contactLine.length > 0 && <p className="muted">{contactLine.join(" · ")}</p>}
        </header>
      )}

      {sections.length === 0 && <p className="muted">This resume has no content yet.</p>}

      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`${idPrefix}-${section.id}`} className="resume-section">
          <h2 id={`${idPrefix}-${section.id}`}>{section.title}</h2>
          {section.entries.map((entry) => {
            const heading = entryHeading(section, entry);
            const text = entry.fields.text ?? entry.fields.description ?? "";
            return (
              <div key={entry.id} className="resume-entry">
                {heading.title && <h3>{heading.title}</h3>}
                {heading.detail && <p className="resume-detail">{heading.detail}</p>}
                {text && <p className="description-text">{text}</p>}
                {entry.bullets.length > 0 &&
                  (section.type === "skills" ? (
                    <p>{entry.bullets.map((b) => b.text).join(", ")}</p>
                  ) : (
                    <ul>
                      {entry.bullets.map((b) => (
                        <li key={b.id}>{b.text}</li>
                      ))}
                    </ul>
                  ))}
              </div>
            );
          })}
        </section>
      ))}
    </article>
  );
}
