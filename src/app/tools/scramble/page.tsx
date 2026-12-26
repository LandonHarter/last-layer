import type { Metadata } from "next";
import { ScrambleView } from "@/components/tools/scramble-view";

export const metadata: Metadata = { title: "Scramble | Last Layer" };

export default function ScramblePage() {
  return <ScrambleView />;
}
