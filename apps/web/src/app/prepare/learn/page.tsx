import type { Metadata } from "next";
import { LearnCatalog } from "@/components/learn/LearnCatalog";

export const metadata: Metadata = { title: "Learn" };

export default function Page() {
  return <LearnCatalog />;
}
