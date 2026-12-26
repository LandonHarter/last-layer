import type { Metadata } from "next";
import { ScramblesView } from "@/components/tools/scrambles-view";
import { ToolPage } from "@/components/tools/tool-page";

export const metadata: Metadata = { title: "Scramble sheet | Last Layer" };

export default function ScramblesPage() {
  return (
    <ToolPage title="Scramble sheet" description="A numbered batch of scrambles for any event, made the way the WCA makes them (4x4 and FTO use random turns). Copy or print the lot.">
      <ScramblesView />
    </ToolPage>
  );
}
