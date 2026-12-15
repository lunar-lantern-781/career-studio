import Link from "next/link";

/**
 * A back arrow at the top of a page. It goes to the page above this one (a lesson to its course, a course to
 * Learn, Learn to Home), not to wherever the browser was last: it always leads the same way, also for someone
 * who arrived by a link. It is a small round arrow on the title's line, so it takes no row of its own; the words
 * say where it goes, to screen readers and as a tooltip.
 */
export function BackLink({ href, to }: { href: string; to: string }) {
  return (
    <Link href={href} className="back-link" title={`Back to ${to}`}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5" />
        <path d="M11 6l-6 6 6 6" />
      </svg>
      <span className="sr-only">Back to {to}</span>
    </Link>
  );
}
