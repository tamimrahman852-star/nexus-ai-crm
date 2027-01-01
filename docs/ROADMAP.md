# NexusAI roadmap (master prompt checklist)

Resume rule: on "next"/"continue", take the first unchecked item. Tick only what is built and pushed.
"(untested live)" means not yet tried with real accounts. The `phase-5` branch holds unmerged earlier work; ask the owner before merging.
Telegram is not wanted. A super admin across sellers was skipped at the owner's request.

## Remaining

### First: live testing
- [ ] Set the environment variables (see the Setup check on /dashboard/admin)
- [ ] Test login, store sync, AI review analysis, a sandbox payment and incoming messages with real accounts
- [ ] Check with two real accounts that neither sees the other's data

### Features
- [ ] Per-model prices; provider fallback; response caching
- [ ] Customer replies from a ticket
- [ ] Browser or mobile push notifications
- [ ] Inbox attachments, email threading, response time figures
- [ ] Multi-product purchase orders; variant stock
- [ ] Customer churn and lifetime value estimates
- [ ] Product trend alerts, return rates, AI summaries
- [ ] Report filters by product and customer segment
- [ ] Business copilot answering questions on store data
- [ ] Workflow branches and drag-and-drop
- [ ] Tracking script, mobile SDK, WooCommerce plugin
- [ ] Write access in the public API, fuller documentation, shared rate limits, usage history
- [ ] More webhook events, replay and test button
- [ ] Shopify reviews and write actions
- [ ] Limits for social channels, customers, orders, comments and storage; feature entitlements by plan
- [ ] Per-operation credit rates; usage warnings by notification
- [ ] Quotation email; per-provider and per-user AI budgets
- [ ] Refund policy page (needs the owner's refund terms); auto-renew; VAT invoice (needs BIN and rate)
- [ ] Finer roles and permissions; UI polish
- [ ] Isolation tests for server routes, background queues, error monitoring, end-to-end tests

## Built
- [x] Login/signup fixes, commerce tables, privacy and terms, env guide
- [x] WooCommerce connect + manual sync: products, customers, orders, reviews (untested live)
- [x] Business page: revenue, orders, top products, lists (untested live)
- [x] AI review moderation: classification, confidence/risk, auto-quarantine policy, admin queue, audit log (untested with a real AI key)
- [x] Moderation follow-ups: opt-in write-back to WooCommerce, threshold, audit log view, exact-duplicate check, restore/flag/resolve (untested live)
- [x] AI request, token and timing log with 30-day summary (provider and model are set by env)
- [x] AI follow-ups: cost estimate, one retry, prompt version, assistant requests logged
- [x] WooCommerce webhooks (orders, products, customers) and scheduled incremental sync (untested live)
- [x] WooCommerce categories, coupons, refunds, shipping, tax, stock history, sync log (untested live)
- [x] WooCommerce product variations and attributes (up to 100 per product; untested live)
- [x] Autopilot: auto spam hiding, review replies with approval, order confirmations, admin activity feed (untested live)
- [x] Real-time autopilot from webhooks, 5-minute backstop, Facebook Page comments (untested live)
- [x] Messenger, Instagram comments/messages, WhatsApp text messages, inbound API for any website or app (untested live)
- [x] YouTube channel comments via Google sign-in, checked on schedule (untested live)
- [x] Email alerts for approvals, automatic complaint tickets with status and notes (untested live)
- [x] Unified inbox for social and app messages: filters, search, reply, assignment, notes, history (untested live)
- [x] Website live chat box with AI replies (untested live)
- [x] Inventory: reorder levels, restock suggestions, suppliers, stock updates, change history (untested live)
- [x] Warehouses: stock per warehouse and transfers (untested live)
- [x] Purchase orders with receiving into a warehouse and cost as expense (untested live)
- [x] Customer 360 basics: orders, spend, segments, history (untested live)
- [x] Product intelligence basics: sales, reviews, complaints, stock estimate (untested live)
- [x] Store workflows: order, review, stock and message rules with notify or ticket actions (untested live)
- [x] Collapsible chat button; urgent-ticket and webhook workflow actions (untested live)
- [x] Read-only API keys, short in-app docs, per-instance rate limit (untested live)
- [x] Signed outbound webhooks (order, review, ticket created) with retries (untested live)
- [x] SSLCommerz subscription payment, monthly and yearly (untested with the gateway)
- [x] Editable plans table, pricing page, daily and monthly AI credits (limits off until BILLING_ENFORCE=true; untested live)
- [x] Pay for a chosen plan through SSLCommerz (USD to BDT rate), with proration on plan change (untested with the gateway)
- [x] Optional limits on store connections and team size; extra AI credit packs (untested live)
- [x] Platform owner page: revenue, estimated cost and profit, expenses, plan editing, giving plans (untested live)
- [x] AI kill switch, daily and monthly budgets, free-user budget, daily request cap (untested live)
- [x] Contact sales form and inquiry tracking on the platform page (untested live)
- [x] Shopify connect and sync: products, customers, orders (untested live)
- [x] Ticket assignment
- [x] CSV import for products and customers; invoices and quotations with print/PDF (untested live)
- [x] Excel (.xlsx) import of products and customers (untested in a browser)
- [x] Expenses, profit and loss per currency, CSV export of business lists and expenses (untested live)
- [x] Custom date range with comparison to the previous period
- [x] Sales report with date, store and country filters; CSV and print/PDF (untested live)
- [x] Weekly sales report by email (untested live)
- [x] Excel (.xlsx) sales report (untested in a browser)
- [x] AI Business Manager: daily to-do list from real data, urgent alerts, Bengali plan (untested live)
- [x] Open orders with WooCommerce status changes on the Today page (untested live)
- [x] Automated data isolation test (`npm run test:isolation`): database rules and report functions; also runs on GitHub
- [x] Discount codes for plans and credit packs (untested live)
- [x] Printable invoice for each paid payment (untested live)
- [x] AI budget alert email at 80% and 100% (untested live)
- [x] Quotation from a sales inquiry with margin check and print/PDF (untested live)
- [x] Monthly add-ons for extra integrations and team members (untested live)
- [x] Refund recording that takes back plan time, credits or add-on (untested live)
- [x] Developer API subscription plans with monthly request quota (quota off until plan limits are on; untested live)
- [x] Platform page: daily revenue and cost chart, plan distribution, CSV (untested live)
- [x] Routine AI tasks can use a cheaper model (cost estimate still uses one price)
- [x] Plan usage with 50/75/90/100% warnings on the billing page (untested live)
- [x] Shopify instant updates for orders, products and customers (untested live)
- [x] Email inbox: forwarded mail appears in the inbox, replies need approval (untested live)
- [x] Reminder three days before a plan ends (untested live)
- [x] Ticket attachments (5 MB, private), storage use on billing, emailing invoices and quotations (untested live)
- [x] Workflow steps with delays, shown as a flow (untested live)
- [x] Ticket resolution targets (4 h high, 24 h normal) with overdue mark; unread marking in the inbox (untested live)
- [x] Reply language choice and ready replies (untested with a real AI key)
- [x] Export and erase a store customer's personal details (messages and tickets are not covered; untested live)
- [x] Self-hosting: Dockerfile, job runner, health check, docs/DEPLOY.md (standalone server tested; Docker image not built yet)
- [x] AI provider and model settings on the platform page (untested with a real key)
