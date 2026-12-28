# NexusAI CRM

An AI-powered CRM and lead automation platform, built as a portfolio-grade B2B SaaS. Visitors can try it instantly as a guest; real accounts get a private workspace backed by Supabase PostgreSQL.

## Two ways in

| | Guest demo | Real account |
| --- | --- | --- |
| How | **Explore live demo** (one click, no form) | Sign up or log in with email and password |
| Data | 18 sample companies, held in memory | Your own leads, stored in PostgreSQL |
| Persistence | Resets on refresh | Saved, private to you (Row Level Security) |
| Needs Supabase keys | No | Yes |

With no environment variables at all, the guest demo works out of the box.

## Features

- **Authentication**: email and password sign-up and login (Supabase Auth), email-confirmation callback, sign-out, and a server-side gate on every dashboard route.
- **Full CRUD on leads**: create, edit, and delete leads in PostgreSQL through a validated form; drag a card to change its stage (optimistic, rolled back if the database refuses it); import and export CSV; log notes on a lead's timeline.
- **A real automation engine**: rules run inside PostgreSQL, on a schedule (every 15 minutes with pg_cron) and on demand with **Run all active rules**. Actions are real: write a follow-up draft to the lead's timeline, set priority to High, notify the owner, or create a follow-up task. Each rule acts once per lead and situation, skips Won and Lost deals, and keeps a run history.
- **Team workspaces with roles**: every account starts with a personal workspace and can create more. Invite teammates as Admin, Sales, or Viewer (invite links are single-use, tied to one email, and expire after 7 days). Leads can be assigned to a teammate, and the pipeline filters by assignee.
- **Audit log**: owners and admins see who created, moved, assigned, or deleted leads, changed rules, invited people, or changed roles.
- **Realtime**: changes by teammates (and by scheduled automations) appear without refreshing, through Supabase Realtime with a one-minute fallback.
- **Send email from the CRM**: write or generate an email in a lead's drawer and send it through Resend. Replies go to your own inbox. Every email is logged on the lead's timeline with its status (sent, delivered, bounced, marked as spam, failed) and, when tracking is on, open and click counts. Addresses that bounce or complain are blocked for the whole workspace.
- **Lead capture**: create public forms (a hosted page, an embeddable iframe, and a web address that accepts leads from Zapier, Make, a Facebook lead ad, or your own backend). Repeat submissions from the same email update the existing lead instead of duplicating it. Admins are notified of each new lead.
- **Won and Lost stages**: the win rate is Won / (Won + Lost), and forecasts only use open deals.
- **Tasks**: a Tasks page (overdue, today, upcoming, completed), tasks on each lead, and an overdue badge in the sidebar. Rules can create tasks for you.
- **Notifications**: a bell in the header shows what the automations did, with unread counts and mark-as-read.
- **Lead Copilot drawer**: 0 to 100 AI score gauge, three buying-intent insights, a recommended next step, an activity timeline, and an outreach email generator (Professional, Concise, Consultative) with one-click copy.
- **Executive overview**: KPI cards, revenue forecast, lead-source chart, and recent AI activity, computed from your real data.
- **AI assistant**: ask about your pipeline in plain words ("Which deals are at risk?", "Who haven't we contacted this week?", "Tell me about Northwind"). It answers from your own data using read-only tools, links every lead it mentions, and works without an API key through a built-in answerer.
- **Win chance**: a model trained on your own won and lost deals estimates each open lead's chance of closing, shows what drives it, and reports how accurate it was on deals it had not seen. It refuses to publish a model when there is too little data or no real pattern.
- **Meeting notes**: paste raw notes, get a summary, decisions, action items with due dates, buying signals, and a suggested stage. You choose what to save; tasks and signals are created only if you tick them.
- **Company lookup**: read a lead's public website (title, description, social links, contact details) and fill in only the fields that are empty.
- **AI engine**: Gemini or OpenAI with strict JSON validation, and an offline fallback so the product never breaks when a key is missing or a provider fails.
- **Sample data on demand**: a new account can load 26 sample companies, tasks, and rules with one click.
- Light and dark themes, keyboard-accessible drag and drop, collapsible sidebar, responsive layout.

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js (App Router, Proxy), React, TypeScript |
| Styling | Tailwind CSS v4, Radix UI primitives, Lucide icons, `next-themes` |
| Auth and database | Supabase Auth and PostgreSQL with Row Level Security (`@supabase/ssr`) |
| Charts, drag and drop | Recharts, `@hello-pangea/dnd` |
| Validation | Zod |
| AI | Google Gemini or OpenAI over `fetch`, with an offline fallback |

## Architecture

```
Browser
  ├─ Landing page ─► "Explore live demo" ─► GET /demo (sets guest cookie) ─► /dashboard
  ├─ /login, /signup ─► Supabase Auth ─► session cookie
  └─ /dashboard  (server layout checks: signed-in user OR guest cookie, else redirect)
       └─ CrmProvider ── chooses a repository:
            ├─ guest → in-memory repository (sample data)
            └─ user  → Supabase repository (PostgreSQL, RLS)

proxy.ts              refreshes the Supabase session on each request, redirects signed-out visitors
POST /api/ai/analyze  requires a user or guest session, rate-limits, validates input and output
```

The UI talks to a small `CrmRepository` interface, so guest and real-account modes share every screen and form.

## Project structure

```
src/
├── proxy.ts                          Session refresh and route protection
├── app/
│   ├── page.tsx                      Landing page
│   ├── (auth)/login, signup          Auth pages
│   ├── auth/callback/route.ts        Email-confirmation callback
│   ├── demo/route.ts                 One-click guest mode
│   ├── api/ai/analyze/route.ts       AI endpoint
│   └── dashboard/                    Overview, pipeline, automations
├── components/
│   ├── auth/auth-form.tsx
│   ├── crm/                          Provider, lead form, delete dialog, empty states
│   ├── dashboard/dashboard-shell.tsx
│   ├── ai/LeadCopilotDrawer.tsx
│   └── ui/                           Button, dialog, select, sheet, table, …
└── lib/
    ├── supabase/                     Browser, server, and proxy clients
    ├── auth/                         Session helper, guest cookie
    ├── data/                         Repository interface, in-memory and Supabase implementations
    ├── ai/                           Engine, offline engine, schemas
    └── demo-data.ts, scoring.ts, analytics.ts, lead-form.ts
supabase/migrations/                  Tables, indexes, triggers, RLS policies (applied automatically)
.github/workflows/supabase-migrate.yml  Applies new migrations on every push to main
```

## Getting started

Requirements: Node.js 20.9 or newer.

```bash
git clone https://github.com/tamimrahman852-star/nexus-ai-crm.git
cd nexus-ai-crm
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and select **Explore live demo**. That works immediately. To enable real accounts, finish the Supabase setup below.

Other scripts: `npm run build`, `npm run start`, `npm run lint`, and `npm run test:security` (81 checks on the company-lookup fetcher: private and internal addresses, redirects, DNS tricks, size limits, and page parsing).

## Supabase setup (real accounts and saved data)

1. **Create a project** at https://supabase.com.
2. **Create the tables.** Either set up automatic updates (next section, recommended), or open **SQL Editor**, paste all of `supabase/migrations/20261129000000_initial_schema.sql`, and run it. It is safe to run again.
3. **Add your keys.** In **Project Settings → API**, copy the Project URL and the `anon` (or publishable) key into `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```
4. **Set the redirect URLs.** In **Authentication → URL Configuration**, set **Site URL** to your site (`http://localhost:3000` locally, your Vercel URL in production) and add `<your site>/auth/callback` under **Redirect URLs**.
5. **Choose the sign-up behavior.** By default Supabase emails a confirmation link before the first login. For a portfolio demo where visitors should get in immediately, turn off **Confirm email** under **Authentication → Sign In / Providers → Email**. Keep it on if you want verified emails.
6. Restart `npm run dev`, then **Sign up**, create a lead, and refresh: it is still there.

Row Level Security is enabled on every table, so a signed-in user can only read and change their own rows, even though the anon key is public. Only the public URL and anon key are used; the service-role key is never needed.

## Automatic database updates

A GitHub Action (`.github/workflows/supabase-migrate.yml`) applies new files from `supabase/migrations/` to your Supabase project every time you push to `main`. Vercel redeploys the app from the same push, so code and database stay in step.

One-time setup, in GitHub → your repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Where to get it |
| --- | --- |
| `SUPABASE_PROJECT_ID` | The part of your project URL before `.supabase.co` |
| `SUPABASE_ACCESS_TOKEN` | Supabase → Account (top-right avatar) → **Access Tokens** → Generate new token |
| `SUPABASE_DB_PASSWORD` | The database password you chose when creating the project (Project Settings → Database → Reset database password if you forgot it) |

Then run the workflow once from the repo's **Actions** tab (**Apply Supabase migrations → Run workflow**). Until the secrets exist, the workflow skips itself and does not fail.

To change the database later, add a **new** file such as `supabase/migrations/20261201000000_add_tags.sql` and push. Never edit a migration that has already been applied.

## Automation engine

Rules are rows in `automation_rules`. The engine (`supabase/migrations/..._tasks_notifications_automation_engine.sql`) is a PostgreSQL function, so it works for every user without a server to keep running.

| Trigger | Matches open leads where |
| --- | --- |
| Idle for more than N days | the last real contact is older than N days (automation activity does not count as contact) |
| Deal value over X | the deal value is above X |
| AI score above N | the score is above N |
| New lead | the lead is still New and was created after the rule |
| Enters Proposal Sent | the lead is in Proposal Sent |

| Action | What it does |
| --- | --- |
| Draft a follow-up email | writes a ready-to-copy draft into the lead's timeline |
| Flag as High Priority | sets the lead's priority to High |
| Notify the deal owner | adds a notification (the bell in the header) |
| Create a follow-up task | adds a task due tomorrow, linked to the lead |
| Assign to the next rep | gives an unassigned lead to the teammate with the fewest open leads (viewers are skipped) and notifies them |

Scheduling uses `pg_cron`. In Supabase it is available under **Database → Extensions**; the migration enables it when it can and otherwise the rules still run whenever someone selects **Run all active rules**. Guest mode runs the same rules in memory.

## Roles

| | Owner | Admin | Sales | Viewer |
| --- | :-: | :-: | :-: | :-: |
| See leads, tasks, pipeline, members | yes | yes | yes | yes |
| Create and edit leads, tasks, notes | yes | yes | yes | no |
| Run automations | yes | yes | yes | no |
| Delete leads | all | all | their own | no |
| Create, change, and delete rules | yes | yes | no | no |
| Invite, remove members, see the audit log | yes | yes | no | no |
| Change an admin's role or remove an admin | yes | no | no | no |
| Delete the workspace | yes | no | no | no |

These rules live in the database (Row Level Security and security-definer functions in `supabase/migrations/..._workspaces_roles_audit.sql`), so they hold even if someone calls the API directly. The interface only hides what a role cannot do.

**Upgrading an existing project:** the migration moves existing leads, tasks, rules, and notifications into a personal workspace owned by their previous owner, so nothing is lost.

**Realtime:** the migration adds the tables to the `supabase_realtime` publication. If you disabled Realtime in your project, enable it under **Database → Replication**.

## Email

Sending goes through [Resend](https://resend.com). Setup:

1. Create a Resend account and an API key.
2. Verify your sending domain in Resend (until you do, Resend only allows `onboarding@resend.dev` sending to your own address, which is fine for a first test).
3. Set `RESEND_API_KEY` and `EMAIL_FROM` (for example `NexusAI CRM <hello@yourdomain.com>`) and redeploy.
4. Open **Integrations** and choose **Send a test email to me**.
5. For bounce and spam reporting, add a Resend webhook pointing at `https://YOUR-SITE/api/webhooks/resend` with the events `email.delivered`, `email.bounced`, `email.complained`, and `email.failed`, and copy its signing secret into `RESEND_WEBHOOK_SECRET`.

How it stays safe:

- The recipient is always the lead's own address, read from the database. The send endpoint never accepts an arbitrary "to" address, so it cannot be used as a mail relay.
- Subjects and display names are stripped of line breaks (no header injection), and message text is HTML-escaped.
- Tracked links are signed. The click endpoint only redirects to a URL that was really written into an email, so it is not an open redirect.
- Webhooks are verified with Resend's Svix signature and reject stale requests.
- There is a per-user rate limit, a per-workspace daily cap (`EMAIL_DAILY_LIMIT`), and an idempotency key so a retry never sends twice.

Notes:

- Open tracking needs a public `https` value for `NEXT_PUBLIC_SITE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Otherwise emails still send, without tracking.
- Open counts are approximate: some mail apps preload images and others block them.
- You are responsible for following the email laws that apply to you (for example, including your postal address and an unsubscribe option in marketing email). The CRM does not add a footer.

## Lead capture

In **Integrations → Lead capture**, create a form. Each form gets:

- a hosted page: `/f/<key>`
- an embed snippet (an `<iframe>`)
- a JSON endpoint for other tools:

```bash
curl -X POST https://YOUR-SITE/api/capture/<key> \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","company":"Analytical Engines","message":"I would like a demo"}'
```

Accepted fields: `name`, `email`, `phone`, `company`, `message`. A new lead lands in stage New with the form's source and priority, and is assigned to the person you chose (or left for an automation rule such as "Assign to the next rep").

Protection: the long key in each address is a secret, a hidden honeypot field catches simple bots, there is a per-IP limit and a per-form limit, input is length-checked in the database, extra fields cannot set a lead's stage or value, and you can pause or delete a form at any time. This needs `SUPABASE_SERVICE_ROLE_KEY` on the server.

## AI assistant

Ask on the **Assistant** page. The assistant has six read-only tools (pipeline summary, lead search, lead detail, tasks, at-risk deals, team workload) and decides which to call. It cannot create, change, send, or delete anything, so text hidden in a lead's notes cannot make it act. Lead notes, emails, and task titles are marked as untrusted data in its prompt, and its replies are rendered as plain text, never as HTML.

- With `AI_PROVIDER=gemini` or `openai` and a key, questions go to that provider's function-calling API (up to 6 tool steps per question).
- With no key, or if the provider is down, a built-in answerer handles the common questions and tells you so.
- **Privacy:** when a provider is connected, your question and the lead details needed to answer it are sent to that provider. Do not connect one if that is not acceptable for your data.
- Real accounts: the server reads your workspace through your own session, so Row Level Security applies. The guest demo sends its in-browser sample data with the request.

## Win chance

The model is a regularised logistic regression written in TypeScript and trained in your browser on this workspace's closed deals (no external service). Inputs: deal size, company size, buying signals, priority, email opens and clicks, logged activity, whether a teammate owns it, and lead source. It deliberately ignores the deal's stage and AI score, which would leak the outcome or be circular.

- It needs at least 10 closed deals, with at least 3 won and 3 lost.
- Accuracy is measured honestly with leave-one-out testing (5-fold for large sets). Below 60% it is not shown.
- Estimates are pulled toward your overall win rate in proportion to how reliable the model tested, so a small dataset never produces a claim of near-certainty.
- The weighted forecast on the overview uses it once it exists.

## Company lookup

`/api/enrich` fetches a lead's website. Because it requests an address a user typed, it is built to resist server-side request forgery: only plain `http` and `https` on ports 80 and 443; no credentials in the address; localhost, internal hostnames, private, link-local, and cloud-metadata addresses are refused; every redirect is checked again; the real IP address is checked at connection time (so DNS tricks cannot slip past); and pages are limited to 500 KB, 8 seconds, and HTML only. It reads only the title, meta tags, and contact and social links, never the page body. It needs a real account and is rate limited. Sites that build their pages entirely with JavaScript may return little.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | For accounts | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `..._PUBLISHABLE_KEY`) | For accounts | Public client key |
| `SUPABASE_SERVICE_ROLE_KEY` | For forms, tracking, webhooks | Server-only. Never expose it to the browser |
| `NEXT_PUBLIC_SITE_URL` | For tracking | Your public https address (also used for page metadata) |
| `RESEND_API_KEY`, `EMAIL_FROM` | For sending email | Resend key and the sender address |
| `RESEND_WEBHOOK_SECRET` | For bounce reports | Signing secret of the Resend webhook |
| `EMAIL_TRACKING_SECRET`, `EMAIL_DAILY_LIMIT` | No | Optional tracking-link secret; daily send cap (default 200) |
| `AI_PROVIDER` | No | `mock` (default), `gemini`, or `openai`. Powers scoring, the assistant, meeting notes, and lookups |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | No | Used when `AI_PROVIDER=gemini`. Model names change, so check the provider's current list if requests fail |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | No | Used when `AI_PROVIDER=openai` |

`NEXT_PUBLIC_*` values are inlined at build time, so set them before you build or deploy. AI keys are server-only.

## Using a real AI provider

Set `AI_PROVIDER=gemini` (or `openai`) and the matching key, restart, and open a lead. The drawer shows which engine answered. If the provider errors or returns invalid JSON, the app falls back to the offline engine.

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import it. Keep the Next.js defaults.
3. Under **Environment Variables**, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and optionally the AI variables, plus `NEXT_PUBLIC_SITE_URL`).
4. Deploy.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to your Vercel URL and add `https://<your-domain>/auth/callback` to the Redirect URLs.

Without the Supabase variables the deployment still works as a guest-only demo.

## Security notes

- Dashboard access is checked in the server layout as well as in the proxy.
- The guest cookie only unlocks the in-memory demo. It carries no database access.
- All database access goes through Row Level Security; policies are in `supabase/migrations/`.
- The AI endpoint requires a user or guest session, limits request size, rate-limits per IP, and validates both input and model output. The in-memory limiter is per instance; use a shared store such as Upstash Redis for a global limit.
- Redirect targets after login are restricted to same-site paths.

## Known limits

- Invites are shared as links (they are not emailed automatically yet). Password reset and social login are not included.
- The assistant is read-only by design: it can tell you what to do, but you do the editing.
- Win chance needs history. A new workspace sees a plain explanation until enough deals have closed.
- Replies to sent emails arrive in the sender's own inbox; they are not pulled back into the CRM timeline.
- A rule fires once per lead per situation (an idle lead can fire again after new real contact and a new quiet spell).
- Realtime delivery needs a live Supabase project and could not be exercised in automated tests here; the one-minute refresh is the fallback.
- The AI score for leads you create is a transparent heuristic (stage, signals, deal size, priority, source). The drawer can still request a deeper read from the AI engine.

## Environment variables kivabe diben (Netlify)

1. Netlify → apnar site → **Site configuration → Environment variables → Add a variable**.
2. Nicher variable gulo add korun, tarpor **Deploys → Trigger deploy**.

| Variable | Kothay paben | Kon kaje |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Login, database (dorkar) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → API Keys | Login, database (dorkar) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API Keys (secret) | Lead form, email tracking, webhook |
| `NEXT_PUBLIC_SITE_URL` | Apnar site address | Email link; domain kinle eta bodlaben |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Apnar email | Privacy/Terms page |
| `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET` | resend.com | Email |
| `AI_PROVIDER`, `GEMINI_API_KEY` ba `OPENAI_API_KEY` | Google AI Studio / OpenAI | AI |

| `STORE_ENCRYPTION_KEY` | Nijei banan: 32+ character random lekha (bodlale store abar connect korte hobe) | WooCommerce key encrypt |

Review decision store-e pathate WooCommerce key-er permission **Read/Write** hote hobe, ar Reviews page-e option ta on korte hobe.

### Auto sync (prottek ghontay)

1. Netlify-te `CRON_SECRET` add korun (random 32+ character).
2. GitHub → Settings → Secrets and variables → Actions-e duto secret din: `CRON_SECRET` (hubohu eki value) ar `SITE_URL` (jemon `https://nexus-ai-crm.netlify.app`).

AI khoroch-er andaj dekhte chaile provider-er price (USD, proti 10 lakh token) din: `NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK`, `NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK`.

### Facebook Page comment

1. developers.facebook.com-e app banan. Netlify-te `META_APP_SECRET` (App settings → Basic) ar `META_VERIFY_TOKEN` (nijer banano lekha) din.
2. App → Webhooks → Page: Callback URL `https://<site>/api/webhooks/meta`, oi verify token, `feed` subscribe korun; Page-ke app-er sathe subscribe korun.
3. Page ID ar Page access token (`pages_manage_engagement`, `pages_read_engagement`) Autopilot page-e din. Onno manush-er page-er jonno Meta App Review lagbe.

**Messenger, Instagram, WhatsApp:** eki webhook URL. Messenger-e `messages`, Instagram-e `comments` ar `messages`, WhatsApp-e `messages` subscribe korun.

**YouTube:** console.cloud.google.com-e project banan, "YouTube Data API v3" on korun, OAuth client (Web application) banan, redirect URI `https://<site>/api/automation/youtube` din. Netlify-te `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` add kore Autopilot page-e **Connect YouTube** chapun. App "Testing" obosthay thakle apnar email test user-e add korun (token 7 din por expire hoy).

**Nijer website/app:**

```
POST https://<site>/api/channels/inbound
Authorization: Bearer <Autopilot page-er API key>
{"id": "comment-123", "message": "Delivery charge koto?"}
```

Uttor: `{"action": "reply" | "hide" | "approval" | "ignored", "reply": "..."}`.

**Shopify:** dev.shopify.com-e app banan (store-er eki organization-e), scope `read_products,read_customers,read_orders`, store-e install korun, Client ID ar Secret Integrations page-e din.

### SSLCommerz billing

Netlify-te din: `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `USD_TO_BDT` (1 dollar = koto taka). Test-er jonno eto-i; live hole `SSLCOMMERZ_LIVE=true`. SSLCommerz merchant panel-e IPN URL din: `https://<site>/api/billing/return`.

### Platform admin

Netlify-te `PLATFORM_ADMIN_EMAIL` din, oi email diye login kore `/dashboard/admin` khulun. Link sidebar-e nei.

AI khoroch komate chaile `GEMINI_SMALL_MODEL` (ba `OPENAI_SMALL_MODEL`) e ekta sosta model-er nam din. Spam/review classification ar chhoto reply oi model-e jabe.

### Email inbox

1. Resend → Receiving theke apnar receiving domain nin (`xxx.resend.app` ba nijer domain).
2. Netlify-te `INBOUND_EMAIL_DOMAIN` ar `NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN`-e oi domain din.
3. Resend → Webhooks: `https://<site>/api/webhooks/resend-inbound`, event `email.received`. Tar signing secret `RESEND_INBOUND_SECRET`-e din.
4. `RESEND_API_KEY` **Full access** hote hobe.

Secret key kokhono `NEXT_PUBLIC_` diye shuru korben na, chat ba GitHub-e diben na.

Notun domain-e gele: `NEXT_PUBLIC_SITE_URL` ar Supabase → Authentication → URL Configuration duto-i bodlaben.

## License

MIT
