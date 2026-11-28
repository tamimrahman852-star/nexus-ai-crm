# NexusAI CRM

An AI-powered CRM and lead automation platform, built as a portfolio-grade B2B SaaS demo. It scores every lead, explains the score, drafts the follow-up email, and shows which automation rules would run on which deals.

The **Explore live demo** button on the landing page opens a populated dashboard with no sign-up.

## Features

- **Landing page** with an interactive preview: pick a lead, watch the AI score gauge move, switch the email tone, and copy the result.
- **Executive overview**: four KPI cards (pipeline value, win rate, active leads, high-intent AI leads), a revenue forecast area chart, a lead-source bar chart, and a feed of recent AI activity.
- **Pipeline** in two views:
  - **Board**: drag-and-drop Kanban with five stages (New, Contacted, Qualified, Proposal Sent, Won), live column totals, and idle-lead flags.
  - **Table**: search, filter by priority, source and stage, and sort by company, value, score or last activity.
  - **CSV import and export** (client-side, with validation and spreadsheet formula-injection protection on export).
- **Lead Copilot drawer**: opens from any lead and shows a 0 to 100 AI score gauge, three buying-intent insights, a recommended next step, an activity timeline, and an outreach email generator with Professional, Concise and Consultative tones plus one-click copy.
- **Automations**: toggle rules such as "draft a follow-up when a lead is idle for more than 3 days" or "flag deals over $10,000 as High Priority", build new rules, and see which leads each rule matches right now.
- **AI engine** with Gemini and OpenAI support, strict JSON validation, and an offline fallback engine so the product never breaks when a key is missing or a provider fails.
- Light and dark themes, keyboard-accessible drag and drop, a collapsible sidebar, and a responsive layout.

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js (App Router), React, TypeScript |
| Styling | Tailwind CSS v4, Radix UI primitives, Lucide icons, `next-themes` |
| Charts | Recharts |
| Drag and drop | `@hello-pangea/dnd` |
| Validation | Zod |
| AI | Google Gemini or OpenAI over `fetch`, with an offline fallback |
| Database (schema ready) | Supabase PostgreSQL with Row Level Security |

## Architecture

```
Browser
  ├─ Landing page ──────────────► interactive preview (demo data)
  └─ /dashboard (shell: sidebar, search, theme)
       ├─ Overview ─────────────► Recharts + KPI helpers
       ├─ Pipeline ─────────────► Kanban / table, CSV in and out
       │     └─ Lead Copilot ──► POST /api/ai/analyze
       └─ Automations ──────────► rule matching on lead data

POST /api/ai/analyze  (Route Handler)
  1. size limit + per-IP rate limit
  2. Zod validation of the request
  3. provider = AI_PROVIDER (gemini | openai | mock)
  4. model JSON output validated with Zod
  5. any failure → offline engine (never a broken UI)
```

## Project structure

```
src/
├── app/
│   ├── page.tsx                      Landing page
│   ├── layout.tsx                    Root layout, fonts, theme provider
│   ├── api/ai/analyze/route.ts       AI endpoint
│   └── dashboard/
│       ├── layout.tsx                Sidebar, workspace switcher, search
│       ├── page.tsx                  Executive overview
│       ├── pipeline/page.tsx         Kanban, table, CSV
│       └── automations/page.tsx      Rule builder and matches
├── components/
│   ├── ai/LeadCopilotDrawer.tsx      Score, insights, timeline, email generator
│   ├── landing/interactive-preview.tsx
│   └── ui/                           Button, card, select, sheet, table, …
├── lib/
│   ├── ai/{engine,mock-engine,schemas}.ts
│   ├── demo-data.ts                  18 companies, activities, rules, KPIs
│   └── utils.ts
└── types/crm.ts                      Shared domain types
supabase/schema.sql                   Tables, indexes, RLS policies
```

## Getting started

Requirements: Node.js 20.9 or newer.

```bash
git clone https://github.com/tamimrahman852-star/nexus-ai-crm.git
cd nexus-ai-crm
npm install
cp .env.example .env.local   # optional: the demo needs no configuration
npm run dev
```

Open http://localhost:3000 and select **Explore live demo**.

Useful scripts: `npm run build`, `npm run start`, `npm run lint`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `AI_PROVIDER` | No | `mock` (default), `gemini`, or `openai` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | No | Used when `AI_PROVIDER=gemini` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | No | Used when `AI_PROVIDER=openai` |
| `NEXT_PUBLIC_SITE_URL` | No | Absolute URL for page metadata |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | No | Reserved for the Supabase layer |

Keep API keys server-side only. None of the AI variables use the `NEXT_PUBLIC_` prefix, so they are never sent to the browser.

## Using a real AI provider

1. Set `AI_PROVIDER=gemini` (or `openai`) and the matching API key in `.env.local`.
2. Restart the dev server.
3. Open a lead. The drawer shows the provider name above the insights.

If the provider errors, times out, or returns JSON that fails validation, the app falls back to the offline engine and logs the reason on the server.

## Database setup (Supabase)

`supabase/schema.sql` defines `leads`, `activities` and `automation_rules`, with enums, indexes, `updated_at` triggers, and Row Level Security so every row belongs to its owner.

1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
3. Add the project URL and keys to `.env.local`.

**Current status:** the demo build keeps all data in memory, so changes reset on refresh. The schema and types are ready for persistence; connecting the UI to Supabase is the main remaining step.

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Leave the framework preset on **Next.js** and the default build settings.
4. Optionally add `AI_PROVIDER` and an API key under **Environment Variables**. Without them the offline engine is used.
5. Select **Deploy**. Set `NEXT_PUBLIC_SITE_URL` to your production URL afterward and redeploy.

## Notes

- Demo data is fictional. Dates are anchored to a fixed reference date so server and client render identically.
- The API rate limiter is in memory and per instance. Use a shared store such as Upstash Redis for a global limit.

## License

MIT
