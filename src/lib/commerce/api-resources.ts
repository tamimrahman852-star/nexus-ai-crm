/** What the public API exposes: table and columns are fixed here, never taken from the request. */
export const API_RESOURCES = {
  products: { table: "products", columns: "id, source_id, name, sku, price, sale_price, stock_quantity, status, categories" },
  customers: { table: "store_customers", columns: "id, source_id, full_name, email, phone, country" },
  orders: { table: "orders", columns: "id, source_id, status, payment_status, total, refunded_total, currency, ordered_at, customer_id" },
  reviews: { table: "reviews", columns: "id, source_id, product_id, rating, content, verified_purchase, ai_label, decision" },
  tickets: { table: "support_tickets", columns: "id, category, priority, message, status, created_at" },
} as const;
