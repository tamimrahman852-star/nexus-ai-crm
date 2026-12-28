"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Store { id: string; name: string; status: string; last_error: string | null }

async function call(url: string, payload: object) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export function ShopifyCard({ workspaceId }: { workspaceId: string }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const { data } = (await getBrowserClient()?.from("stores").select("id, name, status, last_error").eq("workspace_id", workspaceId).eq("platform", "shopify")) ?? {};
    setStores(data ?? []);
  }, [workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function run(task: () => Promise<void>) {
    setBusy("Working…");
    try {
      await task();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Something went wrong.");
    }
    setBusy("");
    await load();
  }

  async function sync(storeId: string) {
    for (const resource of ["products", "customers", "orders"]) {
      let after: string | null = null;
      do {
        setBusy(`Syncing ${resource}…`);
        after = (await call("/api/stores/shopify", { action: "sync", storeId, resource, after })).next;
      } while (after);
    }
    toast.success("Shopify sync finished");
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = Object.fromEntries(new FormData(element));
    void run(async () => {
      const { storeId } = await call("/api/stores/shopify", { action: "connect", ...values });
      element.reset();
      await sync(storeId);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Shopify</CardTitle>
        <CardDescription>Create an app in Shopify’s Dev Dashboard (same organization as the store) with read_products, read_customers and read_orders, install it, then enter its client ID and secret. Orders cover the last 60 days.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {stores.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
            <div className="min-w-0">
              <p className="font-medium break-all">{s.name}</p>
              <p className="text-muted-foreground">{s.status}</p>
              {s.last_error && <p className="text-destructive">{s.last_error}</p>}
            </div>
            {s.status !== "disconnected" && (
              <div className="flex gap-2">
                <Button variant="outline" disabled={!!busy} onClick={() => void run(() => sync(s.id))}>Sync now</Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => void run(async () => {
                  const { failed } = await call("/api/stores/shopify", { action: "webhooks", storeId: s.id });
                  if (failed.length) toast.error(failed.join(" · "));
                  else toast.success("Instant updates are on");
                })}>Instant updates</Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => void run(async () => { await call("/api/stores/woocommerce", { action: "disconnect", storeId: s.id }); })}>Disconnect</Button>
              </div>
            )}
          </div>
        ))}
        <form onSubmit={connect} className="grid gap-2">
          <Input name="shop" required placeholder="yourstore.myshopify.com" aria-label="Store address" />
          <Input name="clientId" required placeholder="Client ID" aria-label="Client ID" autoComplete="off" />
          <Input name="clientSecret" type="password" required placeholder="Client secret" aria-label="Client secret" autoComplete="off" />
          <Button type="submit" disabled={!!busy}>Connect Shopify</Button>
        </form>
        {busy && <p role="status" className="text-muted-foreground">{busy}</p>}
      </CardContent>
    </Card>
  );
}
