import type { Metadata } from "next";
import { FindJobsEntry } from "@/components/FindJobsEntry";

export const metadata: Metadata = { title: "Search jobs" };

export default function Page() {
  return <FindJobsEntry />;
}
