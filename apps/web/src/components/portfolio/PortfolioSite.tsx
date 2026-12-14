"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isWebAddress, type PortfolioContent } from "@/lib/portfolio";

/**
 * The "interactive" design (ADR 0045): a portfolio as a small website of its own. The name fills the first
 * screen, a menu follows the reader down the page, sections glide in, cards lean towards the pointer, and a
 * soft light follows it.
 *
 * Everything that moves is decoration laid over a page that is complete without it: the words are all in the
 * first answer from the server, nothing is hidden until scripts have run, and none of it starts for a reader
 * who has asked for less motion or who has no pointer that hovers (a phone). As everywhere in a portfolio,
 * what the person typed is shown as text, and a link is made only from an ordinary web address.
 *
 * `live` is the public page. In the editor's preview the page sits inside a box, so the menu does not stick
 * and the ring that follows the pointer is left out.
 */
export function PortfolioSite({ content, live = false, preview = false }: { content: PortfolioContent; live?: boolean; preview?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<string | null>(null);

  const links = content.links.filter((l) => isWebAddress(l.url));
  const paragraphs = content.about.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const outside = { target: "_blank", rel: "noopener noreferrer nofollow ugc" } as const;
  const mail = content.email ? `mailto:${encodeURIComponent(content.email).replace(/%40/g, "@")}` : null;
  const initials = content.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]?.toUpperCase() ?? "").join("");

  const sections = [
    paragraphs.length > 0 && { id: "pfx-about", label: "About" },
    content.skills.length > 0 && { id: "pfx-skills", label: "Skills" },
    content.projects.length > 0 && { id: "pfx-projects", label: "Projects" },
    content.experience.length > 0 && { id: "pfx-experience", label: "Experience" },
    content.education.length > 0 && { id: "pfx-education", label: "Education" },
    (mail || links.length > 0) && { id: "pfx-contact", label: "Contact" },
  ].filter((s): s is { id: string; label: string } => Boolean(s));
  const sectionIds = sections.map((s) => s.id).join(",");
  const first = sections[0];

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const cleanups: (() => void)[] = [];
    const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K, handler: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, handler as EventListener, options);
      cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
    };

    // Where the reader is: how far down the page, and which section the menu should mark. Not motion as such,
    // so it is done for everyone.
    const progress = () => {
      const box = el.getBoundingClientRect();
      const span = box.height - window.innerHeight;
      el.style.setProperty("--pfx-progress", span > 0 ? String(Math.min(1, Math.max(0, -box.top / span))) : "0");
    };
    progress();
    on(window, "scroll", progress, { passive: true });
    on(window, "resize", progress, { passive: true });
    const marker = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    el.querySelectorAll<HTMLElement>("section[id]").forEach((s) => marker.observe(s));
    cleanups.push(() => marker.disconnect());

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) return () => cleanups.forEach((c) => c());

    // Sections glide in as they are reached. Only now are the ones further down made to wait: until this
    // line runs, and for anyone it does not run for, the whole page is simply there.
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            reveal.unobserve(entry.target);
          }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    el.dataset.motion = "on";
    el.querySelectorAll<HTMLElement>(".pfx-reveal").forEach((r) => reveal.observe(r));
    cleanups.push(() => {
      reveal.disconnect();
      delete el.dataset.motion;
    });

    // The rest follows a pointer that hovers: a mouse or a trackpad, not a finger.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => cleanups.forEach((c) => c());

    let frame = 0;
    let pointer = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    const at = { ...pointer };
    let over = false;
    const draw = () => {
      // The ring trails the pointer a little, which is what makes it read as following rather than stuck to it.
      at.x += (pointer.x - at.x) * 0.2;
      at.y += (pointer.y - at.y) * 0.2;
      if (ring.current) ring.current.style.transform = `translate3d(${at.x}px, ${at.y}px, 0) translate(-50%, -50%) scale(${over ? 1.9 : 1})`;
      frame = Math.abs(pointer.x - at.x) + Math.abs(pointer.y - at.y) > 0.3 ? requestAnimationFrame(draw) : 0;
    };
    on(window, "pointermove", (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      const box = el.getBoundingClientRect();
      // The light in the page, in the page's own coordinates; and the pointer's place on the screen from -1 to 1,
      // which the shapes behind the name drift against.
      el.style.setProperty("--pfx-x", `${e.clientX - box.left}px`);
      el.style.setProperty("--pfx-y", `${e.clientY - box.top}px`);
      el.style.setProperty("--pfx-dx", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      el.style.setProperty("--pfx-dy", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      el.dataset.pointer = "on";
      over = e.target instanceof Element && e.target.closest("a, button, .pfx-card") !== null;
      if (!frame) frame = requestAnimationFrame(draw);
    }, { passive: true });
    on(el, "pointerleave", () => delete el.dataset.pointer);
    cleanups.push(() => {
      if (frame) cancelAnimationFrame(frame);
      delete el.dataset.pointer;
    });

    // A card leans towards the pointer and carries a highlight under it.
    el.querySelectorAll<HTMLElement>(".pfx-card").forEach((card) => {
      on(card, "pointermove", (e) => {
        const box = card.getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width;
        const y = (e.clientY - box.top) / box.height;
        card.style.setProperty("--pfx-rx", `${((0.5 - y) * 9).toFixed(2)}deg`);
        card.style.setProperty("--pfx-ry", `${((x - 0.5) * 11).toFixed(2)}deg`);
        card.style.setProperty("--pfx-gx", `${(x * 100).toFixed(1)}%`);
        card.style.setProperty("--pfx-gy", `${(y * 100).toFixed(1)}%`);
      });
      on(card, "pointerleave", () => ["--pfx-rx", "--pfx-ry"].forEach((p) => card.style.removeProperty(p)));
    });
    // A button is drawn a little way towards the pointer, and let go when it leaves.
    el.querySelectorAll<HTMLElement>(".pfx-magnet").forEach((button) => {
      on(button, "pointermove", (e) => {
        const box = button.getBoundingClientRect();
        button.style.setProperty("--pfx-tx", `${((e.clientX - box.left - box.width / 2) * 0.25).toFixed(1)}px`);
        button.style.setProperty("--pfx-ty", `${((e.clientY - box.top - box.height / 2) * 0.35).toFixed(1)}px`);
      });
      on(button, "pointerleave", () => ["--pfx-tx", "--pfx-ty"].forEach((p) => button.style.removeProperty(p)));
    });
    return () => cleanups.forEach((c) => c());
    // What is on the page decides what there is to watch: start again when the sections or their cards change.
  }, [sectionIds, content.projects.length, content.experience.length, live]);

  const contactLinks = (magnet: boolean) => (
    <>
      {mail && (
        <li>
          <a className={`pfx-button pfx-button-main${magnet ? " pfx-magnet" : ""}`} href={mail}>
            Email me
          </a>
        </li>
      )}
      {links.map((link, i) => (
        <li key={i}>
          <a className={`pfx-button${magnet ? " pfx-magnet" : ""}`} href={link.url} {...outside}>
            {link.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </>
  );

  // A heading a level down in the editor's preview, under the editor's own (see PortfolioPage).
  const Title = preview ? "h2" : "h1";
  return (
    <div ref={root} className={`pf pfx${live ? " pfx-live" : ""}`}>
      {live && <div ref={ring} className="pfx-ring" aria-hidden="true" />}
      <div className="pfx-light" aria-hidden="true" />

      {sections.length > 0 && (
        <nav className="pfx-nav" aria-label="Sections of this page">
          <a className="pfx-mark" href="#pfx-top">
            <span aria-hidden="true">{initials || "•"}</span>
            <span className="sr-only">Back to the top</span>
          </a>
          <ul>
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} aria-current={current === s.id ? "location" : undefined}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
          <span className="pfx-progress" aria-hidden="true" />
        </nav>
      )}

      <header id="pfx-top" className="pfx-hero">
        <div className="pfx-shapes" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="pfx-hero-text">
          <p className="pfx-hello">Hello, I am</p>
          <Title className="pf-name">
            {content.name.split(/(\s+)/).map((part, i) =>
              /^\s+$/.test(part) ? (
                " "
              ) : (
                <span key={i} className="pfx-word" style={{ "--i": i / 2 } as CSSProperties}>
                  {part}
                </span>
              ),
            )}
          </Title>
          {content.headline && <p className="pfx-headline">{content.headline}</p>}
          {content.location && <p className="pfx-location">{content.location}</p>}
          {(mail || links.length > 0) && (
            <ul className="pfx-buttons" aria-label="Contact and links">
              {contactLinks(true)}
            </ul>
          )}
        </div>
        {first && (
          <a className="pfx-down" href={`#${first.id}`}>
            <span aria-hidden="true" className="pfx-down-line" />
            Scroll
            <span className="sr-only"> down to {first.label}</span>
          </a>
        )}
      </header>

      <div className="pfx-body">
        {paragraphs.length > 0 && (
          <section id="pfx-about" aria-labelledby="pfx-about-h" className="pfx-section pfx-reveal">
            <h2 id="pfx-about-h">
              <span aria-hidden="true">01</span> About
            </h2>
            <div className="pfx-about">
              {paragraphs.map((p, i) => (
                <p key={i} className={i === 0 ? "pfx-lead" : undefined}>
                  {p}
                </p>
              ))}
            </div>
          </section>
        )}

        {content.skills.length > 0 && (
          <section id="pfx-skills" aria-labelledby="pfx-skills-h" className="pfx-section pfx-reveal">
            <h2 id="pfx-skills-h">
              <span aria-hidden="true">02</span> Skills
            </h2>
            <ul className="pfx-skills">
              {content.skills.map((skill, i) => (
                <li key={skill} style={{ "--i": i } as CSSProperties}>
                  {skill}
                </li>
              ))}
            </ul>
          </section>
        )}

        {content.projects.length > 0 && (
          <section id="pfx-projects" aria-labelledby="pfx-projects-h" className="pfx-section pfx-reveal">
            <h2 id="pfx-projects-h">
              <span aria-hidden="true">03</span> Projects
            </h2>
            <ul className="pfx-cards">
              {content.projects.map((project, i) => (
                <li key={i} className="pfx-card">
                  <span className="pfx-card-no" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3>{project.name}</h3>
                  {project.description && <p>{project.description}</p>}
                  {project.technologies.length > 0 && (
                    <ul className="pfx-tech" aria-label="Built with">
                      {project.technologies.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  )}
                  {isWebAddress(project.url) && (
                    <p className="pfx-card-link">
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
          <section id="pfx-experience" aria-labelledby="pfx-experience-h" className="pfx-section pfx-reveal">
            <h2 id="pfx-experience-h">
              <span aria-hidden="true">04</span> Experience
            </h2>
            <ol className="pfx-line">
              {content.experience.map((role, i) => (
                <li key={i} className="pfx-reveal">
                  {role.period && <p className="pfx-when">{role.period}</p>}
                  <div>
                    <h3>{role.title || role.organisation}</h3>
                    {role.title && role.organisation && <p className="pfx-where">{role.organisation}</p>}
                    {role.summary && <p>{role.summary}</p>}
                    {role.points.length > 0 && (
                      <ul className="pfx-points">
                        {role.points.map((point, n) => (
                          <li key={n}>{point}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {content.education.length > 0 && (
          <section id="pfx-education" aria-labelledby="pfx-education-h" className="pfx-section pfx-reveal">
            <h2 id="pfx-education-h">
              <span aria-hidden="true">05</span> Education
            </h2>
            <ul className="pfx-school">
              {content.education.map((item, i) => (
                <li key={i}>
                  <h3>{item.qualification || item.institution}</h3>
                  {item.qualification && item.institution && <p className="pfx-where">{item.institution}</p>}
                  {item.period && <p className="pfx-when">{item.period}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {(mail || links.length > 0) && (
          <section id="pfx-contact" aria-labelledby="pfx-contact-h" className="pfx-section pfx-contact pfx-reveal">
            <h2 id="pfx-contact-h">Get in touch</h2>
            <p className="pfx-contact-line">The quickest ways to reach me are here.</p>
            <ul className="pfx-buttons" aria-label="Ways to reach me">
              {contactLinks(true)}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
