"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { downloadCsv } from "@/lib/commerce/csv";
import { getBrowserClient } from "@/lib/supabase/client";

interface Item { id: string; name: string; stock: number | null; reorder_level: number; supplier_id: string | null; sold_30d: number; platform: string }
interface Supplier { id: string; name: string; contact: string }
interface Move { id: string; previous_quantity: number | null; quantity: number | null; created_at: string; products: { name: string } | null }

/** Enough for 30 more days at the recent rate of sale, plus the reorder level. An estimate, not an order. */
const suggest = (i: Item) => (i.stock != null && i.stock <= i.reorder_level ? Math.max(Number(i.sold_30d) + i.reorder_level - i.stock, 0) : 0);

export default function InventoryPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [items, setItems] = useState<Item[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const [list, sup, log] = await Promise.all([
      db.rpc("inventory_list", { p_ws: workspaceId, p_search: search }),
      db.from("suppliers").select("id, name, contact").eq("workspace_id", workspaceId).order("name"),
      db.from("inventory_movements").select("id, previous_quantity, quantity, created_at, products(name)").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(15),
    ]);
    if (list.error || sup.error || log.error) toast.error("Inventory could not be loaded.");
    setItems((list.data ?? []) as Item[]);
    setSuppliers(sup.data ?? []);
    setMoves((log.data ?? []) as unknown as Move[]);
  }, [mode, workspaceId, search]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function rule(item: Item, change: { reorder_level?: number; supplier_id?: string | null }) {
    const { error } = (await getBrowserClient()?.from("product_supply").upsert({ product_id: item.id, workspace_id: workspaceId, reorder_level: item.reorder_level, supplier_id: item.supplier_id, ...change })) ?? {};
    if (error) toast.error("Not saved.");
    await load();
  }

  async function setStock(item: Item, value: string) {
    const stock = Number(value);
    if (value === "" || stock === item.stock || !window.confirm(`Set stock of "${item.name}" to ${stock}?`)) return;
    const response = await fetch("/api/inventory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: item.id, stock }) }).catch(() => null);
    if (response?.ok) toast.success("Stock updated");
    else toast.error((await response?.json().catch(() => null))?.error ?? "Not updated.");
    await load();
  }

  async function addSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = Object.fromEntries(new FormData(element));
    const { error } = (await getBrowserClient()?.from("suppliers").insert({ workspace_id: workspaceId, ...values })) ?? {};
    if (error) return void toast.error("The supplier was not saved.");
    element.reset();
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Inventory needs a real account with a connected store.</p>;
  const reorder = (items ?? []).filter((i) => suggest(i) > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-56" placeholder="Search product" aria-label="Search product" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button size="sm" variant="outline" disabled={!reorder.length} onClick={() => downloadCsv("restock-list", ["product", "stock", "sold in 30 days", "suggested quantity", "supplier"], reorder.map((i) => [i.name, i.stock, Number(i.sold_30d), suggest(i), suppliers.find((s) => s.id === i.supplier_id)?.name ?? ""]))}>Restock list ({reorder.length})</Button>
      </div>
      {!items && <p className="text-sm text-muted-foreground">Loading…</p>}
      {items?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No products found.</p>}
      {items?.map((i) => (
        <div key={i.id} className="space-y-2 rounded-md border p-3 text-sm">
          <p className="font-medium">{i.name}</p>
          <p className={suggest(i) ? "text-destructive" : "text-muted-foreground"}>Stock {i.stock ?? "not tracked"} · sold {i.sold_30d} in 30 days{suggest(i) > 0 && ` · reorder about ${suggest(i)}`}</p>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && i.platform !== "shopify" && <label className="flex items-center gap-1">Stock<Input key={i.stock} type="number" min={0} step={1} className="w-20" defaultValue={i.stock ?? ""} onBlur={(e) => void setStock(i, e.target.value)} /></label>}
            <label className="flex items-center gap-1">Reorder at<Input key={i.reorder_level} type="number" min={0} step={1} className="w-20" defaultValue={i.reorder_level} onBlur={(e) => { const level = Number(e.target.value); if (level !== i.reorder_level) void rule(i, { reorder_level: level }); }} /></label>
            <select aria-label={`Supplier of ${i.name}`} className="rounded-md border bg-background px-2 py-1" value={i.supplier_id ?? ""} onChange={(e) => void rule(i, { supplier_id: e.target.value || null })}>
              <option value="">No supplier</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
      ))}
      <Card>
        <CardHeader><CardTitle>Suppliers</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <form onSubmit={addSupplier} className="grid gap-2 sm:grid-cols-3">
            <Input name="name" required maxLength={200} placeholder="Supplier name" />
            <Input name="contact" placeholder="Phone or email" />
            <Button type="submit">Add</Button>
          </form>
          {suppliers.map((s) => <p key={s.id}>{s.name} <span className="text-muted-foreground">{s.contact}</span></p>)}
        </CardContent>
      </Card>
      {moves.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Recent stock changes</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {moves.map((m) => <p key={m.id}>{m.products?.name}: {m.previous_quantity ?? "?"} → {m.quantity ?? "?"} <span className="text-muted-foreground">{new Date(m.created_at).toLocaleString()}</span></p>)}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
