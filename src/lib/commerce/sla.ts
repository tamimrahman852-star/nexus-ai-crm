/** Target time to resolve a ticket, counted from when it was opened. */
export const SLA_HOURS: Record<string, number> = { high: 4, normal: 24 };

export function slaState(createdAt: string, priority: string, now = Date.now()) {
  const due = Date.parse(createdAt) + (SLA_HOURS[priority] ?? 24) * 3_600_000;
  const hours = Math.ceil(Math.abs(due - now) / 3_600_000);
  return now > due ? { overdue: true, text: `Overdue by about ${hours} h` } : { overdue: false, text: `Due in about ${hours} h` };
}
