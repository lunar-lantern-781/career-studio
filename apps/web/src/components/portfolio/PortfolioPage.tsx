import { isWebAddress, type PortfolioContent, type PortfolioDesign } from "@/lib/portfolio";
import { PortfolioSite } from "./PortfolioSite";

/**
 * A portfolio as it is read: the page strangers see, and the preview the person sees while editing. Everything
 * in it is somebody's own words and is shown as text, never as markup. A link is made only from an ordinary web
 * address, opens in a new tab, and tells the other site nothing about where the visitor came from.
 */
// In the editor's preview the page sits under the editor's own heading: its title is then a heading a level
// below it, so a screen has one main heading. It looks the same either way.
export function PortfolioPage({ content, design, live = false, preview = false }: { content: PortfolioContent; design: PortfolioDesign; live?: boolean; preview?: boolean }) {
  // The interactive design is a small website of its own, with its own structure (ADR 0045).
  const Title = preview ? "h2" : "h1";
  if (design === "interactive") return <PortfolioSite content={content} live={live} preview={preview} />;
  const links = content.links.filter((l) => isWebAddress(l.url));
  const paragraphs = content.about.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const outside = { target: "_blank", rel: "noopener noreferrer nofollow ugc" } as const;

  return (
    <article className={`pf pf-${design}`}>
      <header className="pf-head">
        <Title className="pf-name">{content.name}</Title>
        {content.headline && <p className="pf-headline">{content.headline}</p>}
        {content.location && <p className="pf-location">{content.location}</p>}
        {(links.length > 0 || content.email) && (
          <ul className="pf-links" aria-label="Contact and links">
            {content.email && (
              <li>
                <a href={`mailto:${encodeURIComponent(content.email).replace(/%40/g, "@")}`}>Email me</a>
              </li>
            )}
            {links.map((link, i) => (
              <li key={i}>
                <a href={link.url} {...outside}>
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="pf-body">
        {paragraphs.length > 0 && (
          <section aria-labelledby="pf-about">
            <h2 id="pf-about">About</h2>
            {paragraphs.map((p, i) => (
              <p key={i} className="pf-text">
                {p}
              </p>
            ))}
          </section>
        )}

        {content.skills.length > 0 && (
          <section aria-labelledby="pf-skills">
            <h2 id="pf-skills">Skills</h2>
            <ul className="pf-chips">
              {content.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </section>
        )}

        {content.projects.length > 0 && (
          <section aria-labelledby="pf-projects">
            <h2 id="pf-projects">Projects</h2>
            <ul className="pf-projects">
              {content.projects.map((project, i) => (
                <li key={i} className="pf-project">
                  <h3>{project.name}</h3>
                  {project.description && <p className="pf-text">{project.description}</p>}
                  {project.technologies.length > 0 && <p className="pf-tech">{project.technologies.join(" · ")}</p>}
                  {isWebAddress(project.url) && (
                    <p>
                      <a href={project.url} {...outside}>
                        See {project.name || "the project"}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {content.experience.length > 0 && (
          <section aria-labelledby="pf-experience">
            <h2 id="pf-experience">Experience</h2>
            <ul className="pf-timeline">
              {content.experience.map((role, i) => (
                <li key={i}>
                  <h3>
                    {role.title}
                    {role.title && role.organisation ? " · " : ""}
                    {role.organisation}
                  </h3>
                  {role.period && <p className="pf-period">{role.period}</p>}
                  {role.summary && <p className="pf-text">{role.summary}</p>}
                  {role.points.length > 0 && (
                    <ul className="pf-points">
                      {role.points.map((point, n) => (
                        <li key={n}>{point}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {content.education.length > 0 && (
          <section aria-labelledby="pf-education">
            <h2 id="pf-education">Education</h2>
            <ul className="pf-timeline">
              {content.education.map((item, i) => (
                <li key={i}>
                  <h3>
                    {item.qualification}
                    {item.qualification && item.institution ? " · " : ""}
                    {item.institution}
                  </h3>
                  {item.period && <p className="pf-period">{item.period}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
