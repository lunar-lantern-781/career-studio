import Link from "next/link";
import { CLAIM, SUPPORT_EMAIL } from "@/lib/copy";
import { LEGAL_ENTITY, LEGAL_PLACE, legalPagesOn } from "@/lib/legal";
import { Placeholder } from "./Placeholder";

/** The footer of every page. Absent while the legal pages are not published. */
export function SiteFooter() {
  if (!legalPagesOn()) return null;
  return (
    <footer className="site-footer" data-testid="site-footer">
      <p>
        Career Studio: a resume written for each job, using only what your resume already says. {CLAIM}
      </p>
      <nav aria-label="Site information">
        <ul>
          <li><Link href="/privacy">Privacy</Link></li>
          <li><Link href="/terms">Terms</Link></li>
          <li><a href={`mailto:${SUPPORT_EMAIL}`}>Contact</a></li>
          <li><Link href="/about">About</Link></li>
        </ul>
      </nav>
      <p>
        Questions? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
      <p>
        © 2026 <Placeholder>{LEGAL_ENTITY}</Placeholder>. Made in <Placeholder>{LEGAL_PLACE}</Placeholder>.
      </p>
    </footer>
  );
}
