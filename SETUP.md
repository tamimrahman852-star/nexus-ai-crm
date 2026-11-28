# NexusAI CRM — Phase 1 Setup

## 1. Create the project (PowerShell or Bash)

```bash
npx create-next-app@latest nexus-ai-crm --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm
cd nexus-ai-crm

# Core dependencies
npm install next-themes lucide-react recharts @hello-pangea/dnd @supabase/supabase-js @supabase/ssr zod papaparse clsx tailwind-merge class-variance-authority date-fns
npm install -D @types/papaparse

# shadcn/ui
npx shadcn@latest init -d
npx shadcn@latest add button card badge input select tabs sheet dropdown-menu avatar switch separator tooltip table scroll-area textarea label progress skeleton dialog sonner
```

Then copy the Phase 1 files into place:

| Source file (this package)   | Destination in your project |
|------------------------------|-----------------------------|
| `supabase/schema.sql`        | `supabase/schema.sql`       |
| `.env.example`               | `.env.example` (then `cp .env.example .env.local`) |
| `src/types/crm.ts`           | `src/types/crm.ts`          |
| `src/lib/demo-data.ts`       | `src/lib/demo-data.ts`      |

Run `npm run dev` and open http://localhost:3000.

## 2. Target folder tree

```
nexus-ai-crm/
├── supabase/
│   └── schema.sql
├── public/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   ├── page.tsx                      # Landing page (Phase 2)
│   │   ├── api/
│   │   │   └── ai/
│   │   │       └── analyze/route.ts      # AI endpoint (Phase 4)
│   │   └── dashboard/
│   │       ├── layout.tsx                # Sidebar shell (Phase 2)
│   │       ├── page.tsx                  # Executive overview (Phase 3)
│   │       ├── pipeline/page.tsx         # Kanban + table (Phase 3)
│   │       └── automations/page.tsx      # Workflow builder (Phase 4)
│   ├── components/
│   │   ├── ui/                           # shadcn/ui (auto-generated)
│   │   └── ai/
│   │       └── LeadCopilotDrawer.tsx     # (Phase 4)
│   ├── lib/
│   │   ├── demo-data.ts                  # Phase 1
│   │   └── utils.ts                      # created by shadcn
│   └── types/
│       └── crm.ts                        # Phase 1
├── .env.example
├── .env.local                            # never commit
└── README.md                             # Phase 4
```
