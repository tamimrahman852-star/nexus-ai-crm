export const RESOURCES = ["products", "customers", "orders", "reviews", "coupons", "variations"] as const;
export type Resource = (typeof RESOURCES)[number];
