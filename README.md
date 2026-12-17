# CotLedger

**Every cot. Every tenant. Every payment.**

CotLedger is a private, production-grade administrative rental property management system built for a 2 BHK residential apartment in Talegaon Dabhade, Pune, Maharashtra, rented to male bachelors on an individual cot basis (3 accommodation areas, 8 rentable cots: `R1-B1..R1-B3`, `R2-B1..R2-B3`, `R3-B1..R3-B2`).

## Key Features

- **Private Role-Based Access Control**: Invite-only family accounts (`OWNER` and configurable `FAMILY` roles), MFA TOTP support, rate-limited auth, session revocation, and server-side RBAC enforcement.
- **8-Cot Visual Property & Room Management**: Exclusive active occupancy enforced by PostgreSQL partial unique constraints, bed reservations, maintenance toggles, and cot transfers that preserve rental cycles and 6-month lock-in dates.
- **Individual Joining-Date Rental Billing Engine**: Exact `Asia/Kolkata` calendar-month arithmetic with 29th/30th/31st anchor restoration, idempotent scheduled/manual rent generation, partial payments, advance credits, and opening balance migration.
- **Equal Electricity Bill Allocation**: Actual bills divided equally across overlapping active/vacated tenancies with deterministic paise rounding, owner-only eligibility adjustments, and separate provider-payment tracking.
- **Security Deposit Liability Ledger**: Refundable liabilities tracked separately from operating revenue and expenses, supporting partial deposits, deductions, and separate refund execution.
- **Notice, Lock-In & Checkout Settlement Engine**: 1-calendar-month notice with 7-day tolerance, 6-month lock-in enforcement requiring owner approval for early checkout, single ₹250 checkout cleaning charge, full-cycle replacement (never double-charged) for insufficient notice, owner overrides with audit reason, and A4 PDF settlement statements.
- **Private Document Vault**: Magic-byte validation (`file-type`), masked Aadhaar reference handling, private storage, short-lived 60s signed URLs, and configurable retention.
- **Reports, Receipts & WhatsApp Reminders**: Cash-basis vs. Accrual-basis operating statements, Indian Financial Year (Apr–Mar) filtering, formula-injection-safe CSV/XLSX exports, A4 PDF receipts, and click-to-chat WhatsApp reminder previews.

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript (strict)
- **Styling & UI**: Tailwind CSS v4, Lucide React, Recharts, Sonner
- **Database & ORM**: PostgreSQL (Supabase-hosted or local PGlite server), Prisma 7 (`@prisma/adapter-pg`, `pg`)
- **Auth & Storage**: Supabase Auth (`@supabase/ssr`) & Supabase private Storage (with self-contained local PostgreSQL auth/storage adapter for local development & E2E testing)
- **Validation & Documents**: Zod v4, `file-type`, PDFKit, ExcelJS
- **Testing**: Vitest (unit & PostgreSQL integration) + Playwright (desktop & mobile E2E)

## Prerequisites

- Node.js 20+ (tested on Node 24.18.1)
- PostgreSQL 15+ / Supabase project (or built-in `npm run dev:local-db` for local PostgreSQL-compatible PGlite server)

## Local Setup & Startup

1. **Install dependencies** (on Windows PowerShell, use `npm.cmd`):
   ```powershell
   npm.cmd install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate `DATABASE_URL`, `DIRECT_URL`, `APP_SECRET`, `CRON_SECRET`, and either Supabase credentials (`AUTH_PROVIDER="supabase"`, `STORAGE_PROVIDER="supabase"`) or local mode (`AUTH_PROVIDER="local"`, `STORAGE_PROVIDER="local"`).
3. **Start local PostgreSQL server (if not using remote Supabase/Postgres)**:
   ```powershell
   npm.cmd run dev:local-db
   ```
4. **Apply database migrations and run production seed**:
   ```powershell
   npm.cmd run db:migrate
   npm.cmd run db:seed
   ```
   > Note: Production seed creates only the property, 3 rooms, 8 cots, and Policy v1—never fake tenants, fake payments, or default passwords.
5. **Create the Owner account securely**:
   ```powershell
   $env:OWNER_EMAIL="owner@yourdomain.com"
   $env:OWNER_NAME="Your Name"
   $env:OWNER_PASSWORD="YourStrongPassword123!"
   npm.cmd run owner:bootstrap
   ```
6. **Start the application**:
   ```powershell
   npm.cmd run dev
   ```
   Visit `http://localhost:3000` (unauthenticated visitors are redirected to `/login`).

## Commands Reference

- `npm.cmd run typecheck` — TypeScript strict check
- `npm.cmd run lint` — ESLint check
- `npm.cmd test` — Vitest unit & PostgreSQL integration tests
- `npm.cmd run test:e2e` — Playwright end-to-end desktop & mobile tests
- `npm.cmd run build` — Production Next.js build
- `npm.cmd run billing:run` — Run idempotent recurring rent generation via CLI

## Scheduled Billing Configuration

Configure a daily cron job (e.g., Vercel Cron or GitHub Actions) to call:
- **Endpoint**: `POST https://<your-domain>/api/cron/billing`
- **Header**: `Authorization: Bearer <CRON_SECRET>`

## Additional Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Financial Calculation & Business Rules](docs/FINANCIAL_RULES.md)
- [Family User Guide (Non-Technical)](docs/FAMILY_USER_GUIDE.md)
- [Deployment, Supabase Storage & Backup/Recovery](docs/DEPLOYMENT_AND_BACKUP.md)
