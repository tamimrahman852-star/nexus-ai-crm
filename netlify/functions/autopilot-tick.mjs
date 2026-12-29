// Backstop for anything a webhook missed: runs every 5 minutes on Netlify.
export default async () => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.URL) return new Response("skipped");
  const call = (path) => fetch(`${process.env.URL}${path}`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } }).catch(() => null);
  await Promise.all([call("/api/cron/autopilot"), call("/api/cron/sync"), call("/api/cron/shopify"), call("/api/cron/briefing"), call("/api/cron/webhooks"), call("/api/cron/report"), call("/api/cron/budget"), call("/api/cron/expiry"), call("/api/cron/rules")]);
  return new Response("ok");
};

export const config = { schedule: "*/5 * * * *" };
