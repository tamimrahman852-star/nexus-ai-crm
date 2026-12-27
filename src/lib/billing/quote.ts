/** Fields of a quotation. The "internal" ones are for the owner's margin check and are never printed. */
export const QUOTE_FIELDS = [
  ["monthly", "Monthly price $"], ["yearly", "Yearly price $"], ["setup", "Setup fee $"], ["discount", "Discount %"], ["tax", "Tax %"],
  ["credits", "AI credits a month"], ["infra", "Internal: infrastructure and API cost a month $"],
] as const;
export const QUOTE_TEXTS = [["includes", "What is included (limits, support, features)"], ["terms", "Payment terms and contract length"], ["valid_until", "Valid until"]] as const;

/** Planning estimate: $0.002 per credit, 5% payment fee, plus the infrastructure figure. */
export function margin(price: number, credits: number, infra: number) {
  if (!(price > 0)) return null;
  const cost = credits * 0.002 + infra + price * 0.05;
  return { cost, percent: ((price - cost) / price) * 100 };
}
