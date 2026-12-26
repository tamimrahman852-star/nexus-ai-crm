"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Warehouse { id: string; name: string; address: string }
interface Product { id: string; name: string; stock_quantity: number | null; warehouse_stock: { warehouse_id: string; quantity: number }[] }

export default function WarehousesPage() {
  const { mode, workspaceId } = useCrm();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let query = db.from("products").select("id, name, stock_quantity, warehouse_stock(warehouse_id, quantity)").eq("workspace_id", workspaceId).order("name").limit(30);
    if (search) query = query.ilike("name", `%${search.replace(/[\\%_]/g, "\\$&")}%`);
    const [list, items] = await Promise.all([db.from("warehouses").select("id, name, address").eq("workspace_id", workspaceId).order("name"), query]);
    if (list.error || items.error) toast.error("Warehouses could not be loaded.");
    setWarehouses(list.data ?? []);
    setProducts((items.data ?? []) as unknown as Product[]);
  }, [mode, workspaceId, search]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = Object.fromEntries(new FormData(element));
    const { error } = (await getBrowserClient()?.from("warehouses").insert({ workspace_id: workspaceId, ...values })) ?? {};
    if (error) return void toast.error("The warehouse was not saved.");
    element.reset();
    await load();
  }

  async function set(productId: string, warehouseId: string, value: string, current: number) {
    const quantity = Number(value);
    if (value === "" || quantity === current) return;
    const { error } = (await getBrowserClient()?.from("warehouse_stock").upsert({ workspace_id: workspaceId, warehouse_id: warehouseId, product_id: productId, quantity }, { onConflict: "warehouse_id,product_id" })) ?? {};
    if (error) toast.error("Not saved. Use a whole number, 0 or more.");
    await load();
  }

  async function transfer(event: FormEvent<HTMLFormElement>, productId: string) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element)) as Record<string, string>;
    const { error } = (await getBrowserClient()?.rpc("transfer_stock", { p_ws: workspaceId, p_product: productId, p_from: form.from, p_to: form.to, p_quantity: Number(form.quantity) })) ?? {};
    if (error) return void toast.error(error.message);
    element.reset();
    toast.success("Stock moved");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Warehouses need a real account.</p>;
  const options = warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Warehouses</h1>
      <p className="text-sm text-muted-foreground">This records where stock sits. It does not change the stock on your store.</p>
      <Card>
        <CardHeader><CardTitle>Your warehouses</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <form onSubmit={add} className="grid gap-2 sm:grid-cols-3">
            <Input name="name" required maxLength={100} placeholder="Warehouse name" />
            <Input name="address" placeholder="Address (optional)" />
            <Button type="submit">Add</Button>
          </form>
          {warehouses.map((w) => <p key={w.id}>{w.name} <span className="text-muted-foreground">{w.address}</span></p>)}
        </CardContent>
      </Card>
      {warehouses.length > 0 && (
        <>
          <Input className="max-w-56" placeholder="Search product" aria-label="Search product" value={search} onChange={(e) => setSearch(e.target.value)} />
          {products?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No products found.</p>}
          {products?.map((p) => {
            const placed = p.warehouse_stock.reduce((sum, s) => sum + s.quantity, 0);
            const over = p.stock_quantity != null && placed > p.stock_quantity;
            return (
              <div key={p.id} className="space-y-2 rounded-md border p-3 text-sm">
                <p className="font-medium">{p.name}</p>
                <p className={over ? "text-destructive" : "text-muted-foreground"}>Store stock {p.stock_quantity ?? "not tracked"} · in warehouses {placed}{over && " · more than the store has"}</p>
                <div className="flex flex-wrap gap-2">
                  {warehouses.map((w) => {
                    const quantity = p.warehouse_stock.find((s) => s.warehouse_id === w.id)?.quantity ?? 0;
                    return <label key={w.id} className="flex items-center gap-1">{w.name}<Input key={quantity} type="number" min={0} step={1} className="w-20" defaultValue={quantity} onBlur={(e) => void set(p.id, w.id, e.target.value, quantity)} /></label>;
                  })}
                </div>
                {warehouses.length > 1 && placed > 0 && (
                  <form onSubmit={(e) => void transfer(e, p.id)} className="flex flex-wrap items-center gap-2">
                    Move
                    <Input name="quantity" type="number" min={1} step={1} required className="w-20" aria-label="Quantity to move" />
                    <select name="from" aria-label="From warehouse" className="rounded-md border bg-background px-2 py-1">{options}</select>
                    →
                    <select name="to" aria-label="To warehouse" defaultValue={warehouses[1].id} className="rounded-md border bg-background px-2 py-1">{options}</select>
                    <Button size="sm" type="submit" variant="outline">Move</Button>
                  </form>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
