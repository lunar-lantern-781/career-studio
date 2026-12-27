import type { Metadata } from "next";
import { MeHome } from "@/components/MeFrame";

export const metadata: Metadata = { title: "Me" };

export default function Page() {
  return <MeHome />;
}
