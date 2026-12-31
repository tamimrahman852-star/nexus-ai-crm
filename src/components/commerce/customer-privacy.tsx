"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/client";

/** Export or erase one customer's data, for privacy requests. */
export function CustomerPrivacy({ workspaceId, customerId, canErase }: { workspaceId: string; customerId: string; canErase: boolean }) {
  const [busy, setBusy] = useState(false);

  async function exportData() {
    const db = getBrowserClient();
    if (!db) return;
    setBusy(true);
    const [customer, orders, reviews] = await Promise.all([
      db.from("store_customers").select("source_id, full_name, email, phone, country").eq("workspace_id", workspaceId).eq("id", customerId).single(),
      db.from("orders").select("source_id, status, total, currency, payment_method, ordered_at, order_items(name, quantity, total)").eq("workspace_id", workspaceId).eq("customer_id", customerId).limit(1000),
      db.from("reviews").select("rating, content, reviewed_at").eq("workspace_id", workspaceId).eq("customer_id", customerId).limit(1000),
    ]);
    setBusy(false);
    if (customer.error || orders.error || reviews.error) return void toast.error("The data could not be exported.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ customer: customer.data, orders: orders.data, reviews: reviews.data }, null, 2)], { type: "application/json" }));
    link.download = `customer-${customerId}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function erase() {
    if (!window.confirm("Erase this customer's name, email, phone and country here? Orders are kept. Your store is not changed. This cannot be undone.")) return;
    setBusy(true);
    const { data, error } = (await getBrowserClient()?.rpc("erase_customer", { p_ws: workspaceId, p_customer: customerId })) ?? {};
    setBusy(false);
    if (error || data !== true) toast.error("The data was not erased.");
    else toast.success("Personal details erased here");
  }

  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void exportData()}>Export data</Button>
      {canErase && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void erase()}>Erase personal details</Button>}
    </div>
  );
}
