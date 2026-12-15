import type { Metadata } from "next";
import { FindJobListing } from "@/components/FindJobListing";

export const metadata: Metadata = { title: "Job listing" };

export default function Page() {
  return <FindJobListing />;
}
