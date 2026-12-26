import "server-only";

/** Settings come from the environment. Sandbox unless SSLCOMMERZ_LIVE is exactly "true". Plan prices are in USD, charged in BDT. */
export function billingConfig() {
  return {
    storeId: process.env.SSLCOMMERZ_STORE_ID,
    password: process.env.SSLCOMMERZ_STORE_PASSWORD,
    live: process.env.SSLCOMMERZ_LIVE === "true",
    base: process.env.SSLCOMMERZ_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com",
    usdToBdt: Number(process.env.USD_TO_BDT) > 0 ? Number(process.env.USD_TO_BDT) : null,
  };
}
