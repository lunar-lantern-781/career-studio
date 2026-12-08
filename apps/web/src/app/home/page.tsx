import type { Metadata } from "next";
import { HomeEntry } from "@/components/HomeEntry";

export const metadata: Metadata = { title: "Home" };

export default function Page() {
  return <HomeEntry />;
}
