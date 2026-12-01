import type { Metadata } from "next";
import Link from "next/link";

import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = { title: "Invite problem" };

export default async function InviteProblemPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { message } = await searchParams;
  const text = (message ?? "This invite could not be accepted.").slice(0, 300);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-md bg-indigo-600 text-sm font-bold text-white">N</span>
          NexusAI CRM
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-xl border bg-card p-6 text-center shadow-xs sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">We could not open that invite</h1>
          <p role="alert" className="mt-3 text-sm text-muted-foreground">
            {text}
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link href="/dashboard" className="inline-flex h-9 items-center justify-center rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500">
              Go to the dashboard
            </Link>
            <Link href="/login" className="inline-flex h-9 items-center justify-center rounded-md border px-4 text-sm font-medium hover:bg-accent">
              Sign in with a different account
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
