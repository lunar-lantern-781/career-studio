import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

/** An address that is not a page of this site: says so plainly and offers the ways back. */
export default function NotFound() {
  return (
    <main className="auth-page" id="main">
      <div className="auth-card card">
        <div className="brand">CAREER STUDIO</div>
        <h1>This page does not exist</h1>
        <p>The address may be mistyped, or the page may have been removed. Nothing of yours is affected.</p>
        <p>
          <Link className="btn btn-primary" href="/today">
            Go to the start page
          </Link>
        </p>
        <p>
          <Link href="/me/resumes">Your resumes</Link> · <Link href="/jobs">Your jobs</Link>
        </p>
      </div>
    </main>
  );
}
