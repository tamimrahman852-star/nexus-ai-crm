"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Named { id: string; name: string }
interface Purchase { id: string; quantity: number; unit_cost: number; currency: string; status: string; ordered_on: string; products: { name: string } | null; suppliers: { name: string; contact: string } | null; warehouses: { name: string } | null }

export default function PurchasesPage() {
  const { mode, workspaceId } = useCrm();
  const [orders, setOrders] = useState<Purchase[] | null>(null);
  const [products, setProducts] = useState<Named[]>([]);
  const [suppliers, setSuppliers] = useState<Named[]>([]);
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let found = db.from("products").select("id, name").eq("workspace_id", workspaceId).order("name").limit(100);
    if (search) found = found.ilike("name", `%${search.replace(/[\\%_]/g, "\\$&")}%`);
    const [list, p, s, w] = await Promise.all([
      db.from("purchase_orders").select("id, quantity, unit_cost, currency, status, ordered_on, products(name), suppliers(name, contact), warehouses(name)").eq("workspace_id", workspaceId).order("ordered_on", { ascending: false }).limit(50),
      found,
      db.from("suppliers").select("id, name").eq("workspace_id", workspaceId).order("name"),
      db.from("warehouses").select("id, name").eq("workspace_id", workspaceId).order("name"),
    ]);
    if (list.error || p.error || s.error || w.error) toast.error("Purchase orders could not be loaded.");
    setOrders((list.data ?? []) as unknown as Purchase[]);
    setProducts(p.data ?? []);
    setSuppliers(s.data ?? []);
    setWarehouses(w.data ?? []);
  }, [mode, workspaceId, search]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element)) as Record<string, string>;
    const { error } = (await getBrowserClient()?.from("purchase_orders").insert({ workspace_id: workspaceId, product_id: form.product, supplier_id: form.supplier || null, warehouse_id: form.warehouse || null, quantity: Number(form.quantity), unit_cost: Number(form.cost) || 0, currency: form.currency.toUpperCase() })) ?? {};
    if (error) return void toast.error("The order was not saved. Check the fields and your permission.");
    element.reset();
    toast.success("Purchase order saved");
    await load();
  }

  async function act(id: string, action: "receive" | "cancel") {
    if (!window.confirm(action === "receive" ? "Mark as received? This adds the stock and records the cost." : "Cancel this order?")) return;
    const db = getBrowserClient();
    if (!db) return;
    setBusy(true);
    const { error } = action === "receive" ? await db.rpc("receive_purchase", { p_id: id }) : await db.from("purchase_orders").update({ status: "cancelled" }).eq("id", id).eq("status", "ordered");
    if (error) toast.error(error.message);
    await load();
    setBusy(false);
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Purchase orders need a real account.</p>;
  const select = "rounded-md border bg-background p-2";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Purchase orders</h1>
      <p className="text-sm text-muted-foreground">Nothing is sent to the supplier automatically. Add suppliers on the Inventory page. Store stock is not changed.</p>
      <Card>
        <CardContent className="space-y-2 text-sm">
          <Input placeholder="Find product" aria-label="Find product" value={search} onChange={(e) => setSearch(e.target.value)} />
          <form onSubmit={create} className="grid gap-2 sm:grid-cols-2">
            <select name="product" required aria-label="Product" className={select}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select name="supplier" aria-label="Supplier" className={select}><option value="">No supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select name="warehouse" aria-label="Warehouse" className={select}><option value="">No warehouse</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
            <Input name="quantity" type="number" min={1} step={1} required placeholder="Quantity" />
            <Input name="cost" type="number" min={0} step="0.01" placeholder="Cost per unit" />
            <Input name="currency" required pattern="[A-Za-z]{3}" defaultValue="BDT" aria-label="Currency" />
            <Button type="submit" disabled={!products.length}>Create order</Button>
          </form>
        </CardContent>
      </Card>
      {orders?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No purchase orders yet.</p>}
      {orders?.map((o) => (
        <div key={o.id} className="space-y-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{o.products?.name} × {o.quantity} · {o.status}</p>
          <p className="break-words text-muted-foreground">{o.ordered_on} · {o.currency} {(o.quantity * Number(o.unit_cost)).toFixed(2)}{o.suppliers && ` · ${o.suppliers.name} ${o.suppliers.contact}`}{o.warehouses && ` → ${o.warehouses.name}`}</p>
          {o.status === "ordered" && (
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => void act(o.id, "receive")}>Received</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(o.id, "cancel")}>Cancel</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
