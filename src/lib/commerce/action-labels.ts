/** Wording and destination for each kind of pending work, most urgent first. */
export const ACTIONS = [
  ["broken_stores", "stores have a sync error", "/dashboard/integrations"],
  ["late_orders", "orders are older than 3 days and not completed", "/dashboard/manager"],
  ["out_of_stock", "products are out of stock", "/dashboard/business"],
  ["messages", "messages or comments are waiting for you", "/dashboard/autopilot"],
  ["replies", "review replies are waiting for approval", "/dashboard/autopilot"],
  ["tickets", "support tickets are open", "/dashboard/tickets"],
  ["new_orders", "orders are waiting to be fulfilled", "/dashboard/manager"],
  ["low_stock", "products are running low (5 or fewer)", "/dashboard/business"],
  ["unpaid_invoices", "sent invoices are unpaid", "/dashboard/invoices"],
] as const;
