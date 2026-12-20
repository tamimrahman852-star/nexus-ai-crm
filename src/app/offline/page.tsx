import type { Metadata } from "next";

import { ReloadButton } from "@/components/pwa/reload-button";

export const metadata: Metadata = { title: "You are offline", robots: { index: false } };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-indigo-600 text-2xl font-bold text-white" aria-hidden>
        N
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">You are offline</h1>
      <p className="text-sm text-muted-foreground">
        NexusAI CRM needs a connection to load your leads, so nothing is shown here. Your data is safe. Reconnect, then try again.
      </p>
      <ReloadButton />
    </main>
  );
}
