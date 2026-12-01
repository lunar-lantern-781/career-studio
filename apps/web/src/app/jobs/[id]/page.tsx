import type { Metadata } from "next";
import { PositionDetail } from "@/components/PositionDetail";

export const metadata: Metadata = { title: "Position" };

export default function PositionPage() {
  return <PositionDetail />;
}
