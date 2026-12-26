import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipsFromUrl, ClipsView } from "@/components/clips/clips-view";

export const metadata: Metadata = { title: "Clips | Last Layer" };

export default function ClipsPage() {
  // Filters live in the URL, which is only known in the browser.
  return (
    <Suspense fallback={<ClipsView />}>
      <ClipsFromUrl />
    </Suspense>
  );
}
