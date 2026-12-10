import type { Metadata } from "next";
import { JobsList } from "@/components/JobsList";

export const metadata: Metadata = { title: "My jobs" };

export default function JobsPage() {
  return <JobsList />;
}
