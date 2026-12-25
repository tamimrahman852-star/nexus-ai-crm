# NexusAI roadmap (master prompt checklist)

Resume rule: on "next"/"continue", take the first unchecked item. Tick only what is built and pushed.
"(untested live)" means not yet tried against a real store. The `phase-5` branch holds unmerged earlier work; ask the owner before merging.

- [x] Login/signup fixes, commerce tables, privacy and terms, env guide
- [x] WooCommerce connect + manual sync: products, customers, orders, reviews (untested live)
- [x] Business page: revenue, orders, top products, lists (untested live)
- [x] AI review moderation: classification, confidence/risk, auto-quarantine policy, admin queue, audit log (untested with a real AI key)
- [x] Moderation follow-ups: opt-in write-back to WooCommerce, threshold, audit log view, exact-duplicate check, restore/flag/resolve (untested live)
- [x] AI request, token and timing log with 30-day summary (provider and model are set by env)
- [x] AI follow-ups: cost estimate, one retry, prompt version, assistant requests logged
- [ ] AI provider and model settings in the UI (set by env today)
- [x] WooCommerce webhooks (orders, products, customers) and scheduled incremental sync (untested live)
- [x] WooCommerce categories, coupons, refunds, shipping, tax, stock history, sync log (untested live)
- [x] WooCommerce product variations and attributes (up to 100 per product; untested live)
- [x] Autopilot: auto spam hiding, review replies with approval, order confirmations, admin activity feed (untested live)
- [x] Real-time autopilot from webhooks, 5-minute backstop, Facebook Page comments (untested live)
- [x] Messenger, Instagram comments/messages, WhatsApp text messages, inbound API for any website or app (untested live)
- [x] YouTube channel comments via Google sign-in, checked on schedule (untested live)
- [x] Email alerts for approvals, automatic complaint tickets with status and notes (untested live)
- [ ] Ticket assignment, SLA, customer replies from a ticket
- [ ] Autopilot follow-ups: email/push notifications, reply language and templates, complaint tickets, AI usage logging for scheduled runs
- [ ] Unified inbox: email, website chat; then WhatsApp, Messenger, Instagram
- [ ] Support tickets, SLA, notifications and preferences
- [ ] Order management and inventory (alerts, forecasting, suppliers, warehouses)
- [ ] Customer 360 and customer intelligence
- [ ] Product intelligence pages
- [ ] Analytics: filters, comparisons, CSV/Excel/PDF export, scheduled reports, AI performance
- [ ] Business copilot on commerce data
- [ ] Visual workflow builder
- [ ] Integration hub: Shopify, custom REST API, tracking SDK/script, mobile SDK, CSV import, OAuth, WooCommerce plugin
- [ ] API platform: keys, scopes, docs, rate limits
- [ ] Outbound webhooks
- [ ] Plans, usage quotas, billing (needs a payment provider)
- [ ] Invoices, quotations, payments, expenses
- [ ] Roles and permissions, grouped navigation, UI polish
- [ ] Super admin panel
- [ ] Security hardening, background queues, monitoring, end-to-end tests
- [x] Shopify connect and sync: products, customers, orders (untested live)
- [x] Ticket assignment
- [ ] Shopify webhooks, reviews and write actions
- [x] CSV import for products and customers; invoices and quotations with print/PDF (untested live)
- [ ] Excel import, invoice emailing, expenses, profit and loss
- [x] Expenses, profit and loss per currency, CSV export of business lists and expenses (untested live)
- [x] Custom date range with comparison to the previous period
- [ ] Excel/PDF reports, scheduled reports, dashboard filters by store, product, country
- [x] AI Business Manager: daily to-do list from real data, urgent alerts, Bengali plan (untested live)
- [x] AI Manager: work list from real data, daily digest, WooCommerce order status changes (untested live)
- [ ] Two-account isolation test on the live database; platform super admin across sellers
