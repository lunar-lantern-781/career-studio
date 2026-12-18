import type { Metadata } from "next";
import { FindJobsEntry } from "@/components/FindJobsEntry";

export const metadata: Metadata = { title: "Find jobs" };

export default function Page() {
  return <FindJobsEntry />;
}
