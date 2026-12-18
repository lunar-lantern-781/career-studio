import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PortfolioPage } from "@/components/portfolio/PortfolioPage";
import type { PublicPortfolio } from "@/lib/portfolio";

// Made on request each time: a portfolio that is taken down must be gone at once, not after a kept copy runs out.
export const dynamic = "force-dynamic";

const apiUrl = process.env.CAREERSTUDIO_API_URL ?? "http://localhost:5280";

/** The published portfolio with this address name, or null. Asked of the API once for the page and its title together. */
const load = cache(async (slug: string): Promise<PublicPortfolio | null> => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) || slug.length > 40) return null;
  try {
    const response = await fetch(`${apiUrl}/api/v1/public/portfolios/${encodeURIComponent(slug.toLowerCase())}`, { cache: "no-store" });
    return response.ok ? ((await response.json()) as PublicPortfolio) : null;
  } catch {
    return null;
  }
});

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const portfolio = await load((await params).slug);
  if (!portfolio) return { title: "Page not found", robots: { index: false, follow: false } };
  const { name, headline, about } = portfolio.content;
  return {
    title: headline ? `${name} · ${headline}` : name,
    description: (about || headline || `${name}'s portfolio`).slice(0, 200),
    // Search engines list the page only if its owner said they may.
    robots: portfolio.searchable ? { index: true, follow: false } : { index: false, follow: false },
  };
}

/** Someone's published portfolio, for anyone with its address. */
export default async function Page({ params }: Props) {
  const portfolio = await load((await params).slug);
  if (!portfolio) notFound();
  return (
    <main id="main" className={portfolio.design === "interactive" ? "pf-shell pf-shell-site" : "pf-shell"}>
      <PortfolioPage content={portfolio.content} design={portfolio.design} live />
      <footer className="pf-foot">
        <p>
          Made with <Link href="/today">Career Studio</Link>
        </p>
      </footer>
    </main>
  );
}
