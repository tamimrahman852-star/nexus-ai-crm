"use client";

import { useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useCrm } from "@/components/crm/crm-provider";

/** Shows a loading state or a retryable error until the workspace data is ready. */
export function DataGate({ children }: { children: ReactNode }) {
  const { status, error, reload } = useCrm();

  if (status === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status" aria-live="polite">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading your workspace…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className="mx-auto mt-16 max-w-md rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center">
        <p className="font-medium">We could not load your data</p>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={reload}>
          <RefreshCw className="size-4" aria-hidden />
          Try again
        </Button>
      </div>
    );
  }

  return <>{children}</>;
}

interface EmptyWorkspaceProps {
  /** Extra actions shown beside "Load sample data" (for example, an Add lead button). */
  children?: ReactNode;
}

/** Shown to a new account with no leads yet. */
export function EmptyWorkspace({ children }: EmptyWorkspaceProps) {
  const { seedSampleData } = useCrm();
  const [busy, setBusy] = useState(false);

  async function handleSeed() {
    setBusy(true);
    try {
      await seedSampleData();
      toast.success("Sample data added to your workspace");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Sample data could not be added. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      <h2 className="text-lg font-semibold">Your workspace is empty</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        Add your first lead, import a CSV, or load 20 sample companies to see how the pipeline, AI scoring, and automations work.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {children}
        <Button variant="outline" onClick={handleSeed} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Load sample data
        </Button>
      </div>
    </div>
  );
}
