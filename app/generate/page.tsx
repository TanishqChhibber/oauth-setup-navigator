import type { Metadata } from "next";
import { Suspense } from "react";
import { GenerateClient } from "@/components/generate-client";

export const metadata: Metadata = {
  title: "Generating guide · OAuth Setup Navigator",
  robots: { index: false },
};

export default function GeneratePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 pb-24 pt-12">
      {/* useSearchParams is request-time data: the shell prerenders, the client part streams in. */}
      <Suspense fallback={<p className="text-sm text-muted">Starting the agent…</p>}>
        <GenerateClient />
      </Suspense>
    </main>
  );
}
