"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DETAILS } from "@/lib/billing/inquiry";

export default function ContactSalesPage() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("sending");
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = { name: form.name, business: form.business, email: form.email, trap: form.trap, details: Object.fromEntries(DETAILS.map(([key]) => [key, form[key]])) };
    const response = await fetch("/api/sales", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (response?.ok) return setState("sent");
    setError((await response?.json().catch(() => null))?.error ?? "Your message was not sent.");
    setState("idle");
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10 text-sm">
      <Link href="/pricing" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">← Pricing</Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Contact sales</h1>
      {state === "sent" ? (
        <p role="status" className="mt-6 rounded-md border p-4">Thank you. We have received your request and will reply by email.</p>
      ) : (
        <form onSubmit={send} className="mt-6 space-y-3">
          <Input name="name" required minLength={2} placeholder="Full name" aria-label="Full name" />
          <Input name="business" required minLength={2} placeholder="Business name" aria-label="Business name" />
          <Input name="email" type="email" required placeholder="Business email" aria-label="Business email" />
          {DETAILS.map(([key, label]) => <Input key={key} name={key} maxLength={1000} placeholder={`${label} (optional)`} aria-label={label} />)}
          <input name="trap" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px]" />
          <p className="text-muted-foreground">We use these details only to answer your request. See our <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send"}</Button>
        </form>
      )}
    </main>
  );
}
