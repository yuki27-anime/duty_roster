# Duty Roster Management

A production-ready full-stack web application for digitizing manual duty roster operations, shift assignments, leave tracking, daily staffing analysis, individual monthly statistics (including the Sunday Off subset rule), immutable audit logging, and structured PDF reporting.

---

## Key Capabilities

- **Duty Manager Authentication**: Protected workspace with Supabase Authentication (when configured) or server-side scrypt/HMAC session auth in local SQLite mode.
- **Staff Management**: Create, search, filter, edit, view, and safely deactivate employees while preventing duplicate Employee IDs and preserving historical name snapshots.
- **Spreadsheet-Style Duty Roster**: Month/year grid with sticky Employee ID & Name columns, horizontal scrolling, dropdown + quick-paint entry for `M`, `E`, `N`, `O`, `CL`, `CCL`, `EL`, `ML`, draft saving, incomplete roster warnings on publish, and post-publish editing.
- **Daily Shift Analysis**: Automatic daily staffing totals for Morning (`M`), Evening (`E`), and Night (`N`), excluding `O` and leave codes, with per-date employee inspection.
- **Individual Monthly Staff Analysis**: Automated calculation of `M`, `E`, `N`, `O`, `Sunday Off`, `EL`, `CL`, `CCL`, and `ML`. **Sunday Off is strictly a subset of Total O** (counting only `O` assignments falling on calendar Sundays, never added on top of `O`).
- **Genuine PDF Reporting**: Multi-page structured PDF generation via `jsPDF` and `jspdf-autotable` supporting Report A (Monthly Duty Roster, A4 Landscape), Report B (Individual Monthly Analysis), Report C (Daily Shift Analysis), and Report D (Complete Combined Monthly Report).
- **Historical Records & Immutable Audit Log**: Archive of all monthly rosters and append-only server-recorded change history filterable by month, employee, and modification date.
- **Progressive Web App (PWA)**: Installable on desktop, Android, and iOS with Web App Manifest, service worker, and in-app install prompt.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React
- **Backend**: Node.js + Express (`server.ts`)
- **Database & Auth**:
  - **Production**: Supabase (PostgreSQL + Row Level Security + Supabase Auth)
  - **Local Preview Fallback**: Node built-in `node:sqlite` (`data/duty_roster.sqlite`) when Supabase environment variables are not yet configured
- **PDF Engine**: `jspdf` + `jspdf-autotable`
- **PWA**: `vite-plugin-pwa`
- **Testing**: `vitest`

> **Environment Note**: This workspace runs on Vite + Express (`server.ts` on port `3000`) as required by the runtime container, rather than a Next.js App Router runtime. All Next.js-named environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) are supported alongside `VITE_*` equivalents via `vite.config.ts` and `server/app.ts`.

---

## Environment Variables (`.env`)

Copy `.env.example` to `.env` and configure the variables below:

| Variable | Where it belongs | Visibility | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` (or `VITE_SUPABASE_URL`) | Frontend & Backend (`.env` / Hosting Public Env) | Public (Safe for browser) | Your Supabase project URL (`https://<ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_ANON_KEY`) | Frontend & Backend (`.env` / Hosting Public Env) | Public (Safe for browser) | Supabase anonymous public key used by the browser Supabase Auth client. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Backend Server ONLY** (`.env` / Hosting Secret Env) | **PRIVATE SECRET** | Used exclusively inside `server/supabaseStore.ts` to verify JWTs and run authorized DB writes. **Never** prefix with `VITE_` or `NEXT_PUBLIC_`, and never expose to browser code. |
| `DUTY_MANAGER_PASSCODE` | Backend Server ONLY (optional) | **PRIVATE SECRET** | Optional static passcode override for local SQLite server mode when Supabase is not configured. |

---

## Supabase Setup & Database Migrations

1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard (or use the Supabase CLI) and execute:
   ```sql
   -- Run the contents of:
   supabase/migrations/0001_initial_schema.sql
   ```
   This creates `profiles`, `staff`, `monthly_rosters`, `duty_assignments`, `audit_logs`, and `hospital_settings` with unique constraints, foreign keys, immutability triggers on `audit_logs`, auto-profile creation on signup, and Row Level Security (`RLS`) policies.
3. In **Authentication -> Providers -> Email**, ensure Email/Password sign-in is enabled.
4. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to your environment secrets and restart the server.

---

## Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional: omit Supabase keys to run in Local SQLite mode)
cp .env.example .env

# 3. Start the full-stack development server on port 3000
npm run dev
```

Open `http://localhost:3000`.
- In **Local SQLite mode** (no Supabase keys), the first visit presents a **Configure Duty Manager Account** form to create your administrator login.
- In **Supabase mode**, sign in or register your Duty Manager account using Supabase Auth.

---

## Running Tests & Verification

```bash
# TypeScript check
npm run lint

# Automated unit & end-to-end workflow tests (13 test suites)
npm test

# Production bundle build
npm run build
```

Test coverage (`tests/calculations.test.ts` and `tests/workflow.test.ts`) verifies:
- 28-day and 29-day February (leap years including 2024, 2028, and century non-leap 2100)
- 30-day and 31-day months
- Months with 4 Sundays vs 5 Sundays
- Employees with zero assignments, leave-only assignments, and mixed assignments
- Strict **Sunday Off ⊆ Total O** invariant across edits (`O` -> `M`, `M` -> `E`)
- Post-publish assignment editing, staff deactivation, historical name snapshot preservation, immutable audit logs, and valid multi-page `%PDF-` output.

---

## Deployment

### Full-Stack Node / Cloud Run / Container Hosting
1. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` as environment secrets.
2. Build the frontend: `npm run build`
3. Start the production server: `NODE_ENV=production npm start` (runs `node server.ts` on port `3000`).

### Vercel Deployment
1. Connect your repository to Vercel.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in **Project Settings -> Environment Variables**.
3. Deploy using `vercel.json` (`npm run build` -> `dist`).

---

## PWA Installation

- **Desktop (Chrome / Edge)**: Click the **Install App** button in the sidebar or browser address bar.
- **Android**: Tap **Install App** in the sidebar/menu or browser prompt.
- **iOS Safari**: Tap **Install on iOS** inside the app for step-by-step **Share -> Add to Home Screen** instructions.

---

## Project Structure

```text
├── public/                      # PWA icons (SVG + 180/192/512/maskable PNGs)
├── scripts/                     # PWA icon generation utility
├── server/
│   ├── app.ts                   # Express API routes, auth middleware, validation
│   ├── sqliteStore.ts           # Local SQLite store & scrypt/HMAC auth fallback
│   ├── supabaseStore.ts         # Supabase PostgreSQL + Auth JWT verification store
│   └── types.ts                 # Server data store interfaces
├── server.ts                    # Full-stack Express + Vite entry point (port 3000)
├── src/
│   ├── components/              # AuthScreen, AssignmentBadge/Legend, ConfirmDialog, PWAInstallButton
│   ├── hooks/                   # usePWAInstall, useOnlineStatus
│   ├── lib/
│   │   ├── api.ts               # Client API & Supabase session manager
│   │   ├── calculations.ts      # Centralized monthly/daily/Sunday Off calculation engine
│   │   ├── constants.ts         # Assignment codes, color palette, calendar constants
│   │   ├── pdfGenerator.ts      # jsPDF + autotable Report A/B/C/D generator
│   │   └── types.ts             # Shared TypeScript domain types
│   ├── pages/                   # All 8 application pages (Dashboard, Staff, Roster, Daily, Monthly, Reports, History, Settings)
│   ├── App.tsx                  # Monochrome app shell, navigation & unsaved-changes guard
│   └── index.css                # Tailwind CSS v4 & typography tokens
├── supabase/migrations/
│   └── 0001_initial_schema.sql  # PostgreSQL schema, constraints, triggers, RLS policies
└── tests/
    ├── calculations.test.ts     # Calculation & Sunday Off unit tests
    └── workflow.test.ts         # Full workflow + PDF output integration test
```
