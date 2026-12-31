"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { CustomerPrivacy } from "@/components/commerce/customer-privacy";
import { useCrm } from "@/components/crm/crm-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

type Money = Record<string, number>;
interface Customer { id: string; full_name: string; email: string | null; orders: number; spent: Money; last_order: string | null; segment: string }
interface Product { id: string; name: string; stock: number | null; units: number; revenue: Money; units_30d: number; reviews: number; rating: number | null; negative: number; complaints: number }
interface History { orders: { id: string; source_id: string; status: string; total: number; currency: string; ordered_at: string | null }[]; reviews: { id: string; rating: number | null; content: string }[] }

const money = (m: Money) => Object.entries(m).map(([c, v]) => `${c} ${Number(v).toLocaleString()}`).join(" · ") || "—";

/** Days of stock left at the last 30 days' rate of sale. A rough estimate, not a promise. */
const runsOut = (p: Product) => (p.stock != null && p.stock > 0 && p.units_30d > 0 ? `about ${Math.round((p.stock / p.units_30d) * 30)} days of stock left` : null);

export default function InsightsPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [tab, setTab] = useState<"Customers" | "Products">("Customers");
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState<{ id: string; history: History } | null>(null);

  useEffect(() => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const { data, error } = await db.rpc(tab === "Customers" ? "customer_insights" : "product_insights", { p_ws: workspaceId, p_search: search });
      if (stale) return;
      if (error) toast.error("Insights could not be loaded.");
      if (tab === "Customers") setCustomers((data ?? []) as Customer[]);
      else setProducts((data ?? []) as Product[]);
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [mode, workspaceId, tab, search]);

  async function toggle(id: string) {
    const db = getBrowserClient();
    if (!db || open?.id === id) return setOpen(null);
    const column = tab === "Customers" ? "customer_id" : "product_id";
    const [orders, reviews] = await Promise.all([
      tab === "Customers" ? db.from("orders").select("id, source_id, status, total, currency, ordered_at").eq("workspace_id", workspaceId).eq("customer_id", id).order("ordered_at", { ascending: false }).limit(10) : Promise.resolve({ data: [], error: null }),
      db.from("reviews").select("id, rating, content").eq("workspace_id", workspaceId).eq(column, id).order("created_at", { ascending: false }).limit(10),
    ]);
    if (orders.error || reviews.error) toast.error("The history could not be loaded.");
    setOpen({ id, history: { orders: (orders.data ?? []) as History["orders"], reviews: reviews.data ?? [] } });
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Insights need a real account with a connected store.</p>;

  const history = (h: History) => (
    <div className="mt-2 space-y-1 border-t pt-2">
      {h.orders.map((o) => <p key={o.id}>#{o.source_id} · {o.status} · {o.currency} {o.total}{o.ordered_at && ` · ${new Date(o.ordered_at).toLocaleDateString()}`}</p>)}
      {h.reviews.map((r) => <p key={r.id} className="break-words text-muted-foreground">{r.rating ?? "?"}★ {r.content}</p>)}
      {h.orders.length + h.reviews.length === 0 && <p className="text-muted-foreground">No history yet.</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Customers and products</h1>
      <p className="text-sm text-muted-foreground">Top 50 from synced data. “At risk” means no paid order for 60 days.</p>
      <div className="flex flex-wrap gap-2">
        {(["Customers", "Products"] as const).map((name) => <Button key={name} size="sm" variant={tab === name ? "default" : "ghost"} onClick={() => { setTab(name); setOpen(null); }}>{name}</Button>)}
        <Input className="max-w-56" placeholder="Search" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {(tab === "Customers" ? customers : products).length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">Nothing found.</p>}
      {tab === "Customers" && customers.map((c) => (
        <div key={c.id} className="rounded-md border p-3 text-sm">
          <button className="w-full text-left" onClick={() => void toggle(c.id)}>
            <span className="flex flex-wrap items-center gap-2 font-medium">{c.full_name || c.email || "Unnamed"}<Badge variant="outline">{c.segment}</Badge></span>
            <span className="block text-muted-foreground">{c.orders} orders · {money(c.spent)}{c.last_order && ` · last ${new Date(c.last_order).toLocaleDateString()}`}</span>
          </button>
          {open?.id === c.id && history(open.history)}
          {open?.id === c.id && <CustomerPrivacy workspaceId={workspaceId} customerId={c.id} canErase={isAdmin} />}
        </div>
      ))}
      {tab === "Products" && products.map((p) => (
        <div key={p.id} className="rounded-md border p-3 text-sm">
          <button className="w-full text-left" onClick={() => void toggle(p.id)}>
            <span className="block font-medium">{p.name}</span>
            <span className="block text-muted-foreground">{p.units} sold · {money(p.revenue)} · stock {p.stock ?? "?"}{runsOut(p) && ` · ${runsOut(p)}`}</span>
            <span className="block text-muted-foreground">{p.reviews} reviews{p.rating != null && ` · ${p.rating}★`} · {p.negative} negative · {p.complaints} complaints</span>
          </button>
          {open?.id === p.id && history(open.history)}
        </div>
      ))}
    </div>
  );
}
