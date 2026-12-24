export const RESOURCES = ["products", "customers", "orders", "reviews"] as const;
export type Resource = (typeof RESOURCES)[number];
