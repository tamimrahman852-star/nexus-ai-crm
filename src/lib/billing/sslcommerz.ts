import "server-only";

/** Settings come from the environment. Sandbox unless SSLCOMMERZ_LIVE is exactly "true". Prices are in BDT. */
export function billingConfig() {
  const price = (value?: string) => (Number(value) > 0 ? Number(value) : null);
  return {
    storeId: process.env.SSLCOMMERZ_STORE_ID,
    password: process.env.SSLCOMMERZ_STORE_PASSWORD,
    live: process.env.SSLCOMMERZ_LIVE === "true",
    base: process.env.SSLCOMMERZ_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com",
    prices: { monthly: price(process.env.BILLING_MONTHLY_BDT), yearly: price(process.env.BILLING_YEARLY_BDT) },
  };
}
