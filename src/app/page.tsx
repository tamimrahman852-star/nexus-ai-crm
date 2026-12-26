import Link from "next/link";
import {
  BarChart3,
  FileSpreadsheet,
  GaugeCircle,
  Kanban,
  MailCheck,
  Workflow,
  type LucideIcon,
} from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { InteractivePreview } from "@/components/landing/interactive-preview";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
}

const FEATURES: Feature[] = [
  {
    icon: GaugeCircle,
    title: "Lead scores you can explain",
    body: "Every lead gets a 0–100 score and three plain-language reasons, such as repeat pricing visits or a forwarded proposal. Reps see why, not just a number.",
  },
  {
    icon: Kanban,
    title: "A pipeline you can drag",
    body: "Move deals between New, Contacted, Qualified, Proposal Sent, and Won on a Kanban board, or switch to a searchable table when you need to filter.",
  },
  {
    icon: MailCheck,
    title: "Follow-ups in your tone",
    body: "Generate an outreach email in a professional, concise, or consultative voice from the lead's real activity, then copy it with one click.",
  },
  {
    icon: Workflow,
    title: "Rules that run in the background",
    body: "Draft a follow-up when a lead goes quiet for three days. Flag any deal over $10,000 as high priority. Turn each rule on or off whenever you like.",
  },
  {
    icon: BarChart3,
    title: "A forecast you can defend",
    body: "Pipeline value, win rate, and a revenue forecast sit on one overview, next to the leads most likely to move this week.",
  },
  {
    icon: FileSpreadsheet,
    title: "CSV in, CSV out",
    body: "Import your existing leads from a spreadsheet and export the filtered view any time. No lock-in.",
  },
];

const STEPS = [
  {
    title: "Bring in your leads",
    body: "Add leads one by one, import a CSV, or load 26 sample B2B accounts. Accounts are stored in your own private database.",
  },
  {
    title: "Let the AI read the signals",
    body: "NexusAI scores each lead from its activity and shows the reasons behind the score.",
  },
  {
    title: "Act on the right deals first",
    body: "Open a lead, review the insights, send the drafted follow-up, and move the deal forward.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-md bg-indigo-600 text-sm font-bold text-white">N</span>
            NexusAI CRM
          </Link>
          <nav className="ml-4 hidden items-center gap-5 text-sm text-muted-foreground md:flex" aria-label="Primary">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "hidden sm:inline-flex")}>
              Log in
            </Link>
            <Link href="/signup" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "hidden sm:inline-flex")}>
              Sign up
            </Link>
            {/* A plain anchor: /demo sets the guest cookie, so it must not be prefetched. */}
            <a href="/demo" className={cn(buttonVariants({ size: "sm" }), "bg-indigo-600 text-white hover:bg-indigo-500")}>
              Explore live demo
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-20">
          <div>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Your pipeline, ranked by who is ready to buy
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
              NexusAI CRM scores every lead, explains the score, and drafts the follow-up, so your team spends the day on the deals that can close.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="/demo" className={cn(buttonVariants({ size: "lg" }), "bg-indigo-600 px-6 text-white hover:bg-indigo-500")}>
                Explore live demo
              </a>
              <a href="#how-it-works" className={buttonVariants({ size: "lg", variant: "outline" })}>
                See how it works
              </a>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">No sign-up needed. Or <Link href="/signup" className="font-medium text-foreground underline underline-offset-4">create a free account</Link> to save your own leads.</p>
          </div>

          <InteractivePreview />
        </section>

        {/* Features */}
        <section id="features" className="border-t bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[18rem_1fr]">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <h2 className="text-3xl font-semibold tracking-tight">Everything a sales team checks before lunch</h2>
              <p className="mt-3 text-muted-foreground">
                One workspace for scoring, pipeline, outreach, and automation.
              </p>
            </div>
            <ul className="divide-y rounded-xl border bg-card">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <li key={title} className="flex gap-4 p-5 sm:p-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-semibold">{title}</h3>
                    <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works (a real sequence, so numbered) */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-xl text-3xl font-semibold tracking-tight">From spreadsheet to prioritized pipeline in three steps</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="relative border-l-2 border-indigo-500/40 pl-5">
                <span className="text-sm font-medium text-indigo-600 dark:text-indigo-400">Step {index + 1}</span>
                <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Final CTA */}
        <section className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-6xl rounded-2xl bg-slate-950 px-6 py-14 text-center text-white dark:border dark:bg-card sm:px-12">
            <h2 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight">See the demo workspace for yourself</h2>
            <p className="mx-auto mt-3 max-w-lg text-slate-300 dark:text-muted-foreground">
              Drag a deal, open a lead, and generate an email. It takes about a minute.
            </p>
            <a href="/demo" className={cn(buttonVariants({ size: "lg" }), "mt-7 bg-white px-6 text-slate-950 hover:bg-slate-200")}>
              Explore live demo
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>NexusAI CRM is a portfolio project built with Next.js, Supabase, and Tailwind CSS.</p>
          <p>Demo data is fictional.</p>
          <p className="flex gap-4">
            <Link href="/pricing" className="hover:underline">Pricing</Link>
            <Link href="/privacy" className="hover:underline">Privacy</Link>
            <Link href="/terms" className="hover:underline">Terms</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
