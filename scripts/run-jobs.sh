#!/bin/sh
# Calls every scheduled job once. Run from cron every 5 minutes, with SITE_URL and CRON_SECRET set.
: "${SITE_URL:?set SITE_URL}" "${CRON_SECRET:?set CRON_SECRET}"
status=0
for job in sync autopilot shopify briefing webhooks report budget expiry rules; do
  curl -fsS -m 60 -X POST -H "Authorization: Bearer $CRON_SECRET" "${SITE_URL%/}/api/cron/$job" >/dev/null || { echo "failed: $job" >&2; status=1; }
done
exit $status
