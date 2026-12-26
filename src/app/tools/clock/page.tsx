import type { Metadata } from "next";
import { ClockView } from "@/components/tools/clock-view";
import { ToolPage } from "@/components/tools/tool-page";

export const metadata: Metadata = { title: "Clock guide | Last Layer" };

export default function ClockPage() {
  return (
    <ToolPage
      title="Clock guide"
      description="Clock has no algorithms to memorize, only an order to do things in. Line up one cross, turn it over, line up the other, match the corners. Scramble your Clock and follow along."
    >
      <ClockView />
    </ToolPage>
  );
}
