/** Turns spreadsheet rows (first row = column names) into the same records a CSV gives. */
export function sheetRecords(rows: unknown[][]): Record<string, string>[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const names = header.map((h) => String(h ?? "").trim().toLowerCase());
  return body
    .filter((row) => row.some((cell) => cell != null && cell !== ""))
    .map((row) => Object.fromEntries(names.map((name, i) => [name, String(row[i] ?? "").trim()])));
}
