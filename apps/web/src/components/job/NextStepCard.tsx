"use client";

import type { ReactNode } from "react";
import type { CardAction, NextCard } from "@/lib/jobPage";

/**
 * The next step for a job, with the only filled button on the page. What is outward is a link: their site in a new tab, or the Gmail draft.
 * Nothing is sent and nothing is applied for the person; the card says so where it matters.
 */
export function NextStepCard({ card, busy = false, plain = false, onAct, note }: { card: NextCard; busy?: boolean; /** Progress or a problem for the step, read out as it changes. */ note?: ReactNode; /** Draw the main button plain: the tab on show has a filled button of its own, and a page has one. */ plain?: boolean; onAct: (action: CardAction) => void }) {
  const { primary } = card;
  return (
    <section className="next" aria-label="Next step" data-testid="next-card">
      <p className="lbl">Next step</p>
      <p className="why why-sentence">{card.why}</p>
      {primary &&
        (primary.href ? (
          <a className={`btn${plain ? "" : " btn-primary"} btn-block btn-lg`} href={primary.href} target={primary.external ? "_blank" : undefined} rel={primary.external ? "noopener noreferrer" : undefined} data-testid="next-step" onClick={() => onAct(primary)}>
            {primary.label}
            {primary.external && <span className="sr-only"> (opens in a new tab)</span>}
          </a>
        ) : (
          <button type="button" className={`btn${plain ? "" : " btn-primary"} btn-block btn-lg`} disabled={busy} aria-busy={busy} data-testid="next-step" onClick={() => onAct(primary)}>
            {primary.label}
          </button>
        ))}
      {note && (
        <p className="why" role="status" data-testid="next-note">
          {note}
        </p>
      )}
      {card.quiet.length > 0 && (
        <div className="after">
          {card.quiet.map((q) =>
            q.href ? (
              <a key={q.id} className="link" href={q.href} data-testid={`next-${q.id}`}>
                {q.label}
              </a>
            ) : (
              <button key={q.id} type="button" className="link" disabled={busy} data-testid={`next-${q.id}`} onClick={() => onAct(q)}>
                {q.label}
              </button>
            ),
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Shown in the next-step place after the person opened Apply or the Gmail draft and came back: nothing moves until they answer.
 * "Not yet" changes nothing; "I applied another way" is the same as yes.
 */
export function ReturnPrompt({ busy, plain = false, onYes, onNotYet }: { busy: boolean; plain?: boolean; onYes: () => void; onNotYet: () => void }) {
  return (
    <section className="next" aria-label="Next step" data-testid="return-prompt">
      <p className="lbl">Next step</p>
      <p className="why">Did you apply?</p>
      <button type="button" className={`btn${plain ? "" : " btn-primary"} btn-block btn-lg`} disabled={busy} onClick={onYes} data-testid="return-yes">
        Yes, I applied
      </button>
      <div className="after">
        <button type="button" className="link" onClick={onNotYet} data-testid="return-not-yet">
          Not yet
        </button>
        <button type="button" className="link" disabled={busy} onClick={onYes} data-testid="next-applied-elsewhere">
          I applied another way
        </button>
      </div>
    </section>
  );
}
