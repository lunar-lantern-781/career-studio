import type { Metadata } from "next";
import { PortfolioEditor } from "@/components/portfolio/PortfolioEditor";

export const metadata: Metadata = { title: "Portfolio" };

export default function Page() {
  return <PortfolioEditor />;
}
