import type { Metadata } from "next";

import { PublicForm } from "@/components/capture/public-form";
import { createAdminClient } from "@/lib/supabase/admin";

// A hosted lead form is meant for visitors, not search engines.
export const metadata: Metadata = { title: "Contact us", robots: { index: false, follow: false } };

const KEY = /^[a-f0-9]{64}$/;

export default async function HostedFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { key } = await params;
  const { sent, error } = await searchParams;

  let title: string | null = null;
  let unavailable = "This form is not available.";

  if (KEY.test(key)) {
    const admin = createAdminClient();
    if (!admin) {
      unavailable = "Lead capture is not set up on this site yet.";
    } else {
      const { data } = await admin.from("capture_forms").select("name").eq("public_key", key).eq("is_active", true).maybeSingle();
      title = data?.name ?? null;
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center px-4 py-8">
      <div className="w-full">
        {title ? (
          <PublicForm formKey={key} title={title} startSent={sent === "1"} initialError={error ? error.slice(0, 200) : null} />
        ) : (
          <div role="alert" className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            {unavailable}
          </div>
        )}
      </div>
    </main>
  );
}
