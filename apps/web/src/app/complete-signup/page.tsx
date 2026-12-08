import type { Metadata } from "next";
import { CompleteSignup } from "@/components/AccountLinks";

export const metadata: Metadata = { title: "Finish creating your account" };

export default function Page() {
  return <CompleteSignup />;
}
