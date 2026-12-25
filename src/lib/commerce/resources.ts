export const RESOURCES = ["products", "customers", "orders", "reviews", "coupons"] as const;
export type Resource = (typeof RESOURCES)[number];
