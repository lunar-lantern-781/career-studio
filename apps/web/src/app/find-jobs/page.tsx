import type { Metadata } from "next";
import { FindJobs } from "@/components/FindJobs";

export const metadata: Metadata = { title: "Find jobs" };

export default function Page() {
  return <FindJobs />;
}
