import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

interface Plan { key: string; name: string; monthly_usd: number | null; yearly_usd: number | null; daily_credits: number | null; monthly_credits: number | null; limits: Record<string, number | null> }
const LABELS: [string, string][] = [["websites", "Websites"], ["integrations", "Integrations"], ["members", "Team members"], ["customers", "Customers"], ["orders", "Orders a month"], ["comments", "Comments a month"]];
const count = (n: number | null | undefined) => (n == null ? "Custom" : n.toLocaleString("en-US"));

export default async function PricingPage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { data } = url && key ? await createClient(url, key).from("billing_plans").select("*").order("position") : { data: null };
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">← NexusAI CRM</Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Pricing</h1>
      <p className="mt-2 text-sm text-muted-foreground">Prices in US dollars. Yearly plans get the same AI credits every month. The business limits are the plan allowances.</p>
      {!data?.length && <p className="mt-6 text-muted-foreground">Plans are not available right now.</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(data as Plan[] | null)?.map((p) => {
          const saving = p.monthly_usd && p.yearly_usd ? Number(p.monthly_usd) * 12 - Number(p.yearly_usd) : 0;
          return (
            <section key={p.key} className={`rounded-lg border p-4 text-sm ${p.key === "professional" ? "border-2 border-indigo-600" : ""}`}>
              <h2 className="text-lg font-semibold">{p.name}</h2>
              {p.key === "professional" && <p className="font-medium text-indigo-600 dark:text-indigo-400">Recommended</p>}
              <p className="mt-2 text-2xl font-semibold">{p.monthly_usd == null ? "Custom" : `$${Number(p.monthly_usd)}`}<span className="text-sm font-normal">{p.monthly_usd == null ? "" : " / month"}</span></p>
              {p.yearly_usd != null && Number(p.yearly_usd) > 0 && <p className="text-muted-foreground">${Number(p.yearly_usd)} / year, save ${saving}</p>}
              <ul className="mt-3 space-y-1">
                <li>{count(p.daily_credits)} AI credits a day</li>
                <li>{count(p.monthly_credits)} AI credits a month</li>
                {LABELS.map(([field, label]) => <li key={field} className="text-muted-foreground">{label}: {count(p.limits[field])}</li>)}
              </ul>
              {p.key === "custom" && email && <a className="mt-3 inline-block font-medium underline" href={`mailto:${email}?subject=NexusAI custom plan`}>Contact sales</a>}
              {p.key !== "custom" && <Link className="mt-3 inline-block font-medium underline" href={p.key === "free" ? "/signup" : `/dashboard/billing?plan=${p.key}`}>{p.key === "free" ? "Start free" : "Subscribe"}</Link>}
            </section>
          );
        })}
      </div>
    </main>
  );
}
