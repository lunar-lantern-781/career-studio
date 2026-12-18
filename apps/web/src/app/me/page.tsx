import type { Metadata } from "next";
import { MeIndex } from "@/components/MeIndex";

export const metadata: Metadata = { title: "Me" };

export default function Page() {
  return <MeIndex />;
}
