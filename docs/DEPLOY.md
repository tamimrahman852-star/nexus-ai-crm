# Nijer domain ar AWS-e launch korar guide

Database, login ar file Supabase-ei thakbe. Sudhu website ta server-e jabe.

## 1. Server
Ubuntu server (AWS EC2 ba Lightsail, komopokkhe 2 GB RAM) nin, Docker install korun, port 80 ar 443 khulun.

## 2. Settings
Server-e project folder-e `.env` file banan (`.env.example` dekhe). Ei file GitHub-e diben na.

## 3. Build ar run
```sh
docker build $(grep '^NEXT_PUBLIC_' .env | sed 's/^/--build-arg /') -t nexusai .
docker run -d --name nexusai --restart unless-stopped --env-file .env -p 127.0.0.1:3000:3000 nexusai
curl http://127.0.0.1:3000/api/health
```
`.env`-e value-r chari pashe quote diben na. `NEXT_PUBLIC_` value bodlale abar build korte hobe.

## 4. Domain ar HTTPS
Domain-er A record server-er IP-te din. Caddy install kore `/etc/caddy/Caddyfile`-e:
```
yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
```
`sudo systemctl reload caddy` dile HTTPS nije hoye jabe.

## 5. Scheduled job
`crontab -e`:
```
*/5 * * * * cd /home/ubuntu/nexus-ai-crm && SITE_URL=$(grep '^NEXT_PUBLIC_SITE_URL=' .env | cut -d= -f2-) CRON_SECRET=$(grep '^CRON_SECRET=' .env | cut -d= -f2-) ./scripts/run-jobs.sh
```
Tarpor GitHub-er `SITE_URL` secret muche din, na hole job dui jayga theke cholbe.

## 6. Domain bodlanor por je je jaygay notun address din
- `.env`: `NEXT_PUBLIC_SITE_URL`
- Supabase → Authentication → URL Configuration
- SSLCommerz IPN, Resend webhook, Meta webhook, Google redirect URI
- WooCommerce ar Shopify webhook (abar add korun)
- Website chat box-er code (abar copy korun)

## 7. Launch-er age
- Supabase-e paid plan ar backup on korun.
- Chat-e share howa sob token ar password bodlan.
- `SSLCOMMERZ_LIVE=true` din sandbox test pass korar por.
