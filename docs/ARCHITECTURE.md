# CotLedger — Architecture & Domain Design

## 1. System Overview

CotLedger is a private, single-repository full-stack operational portal built with Next.js App Router, TypeScript (strict), Tailwind CSS v4, Prisma ORM (PostgreSQL / Supabase), and Supabase Auth + Storage (with a self-contained local PostgreSQL + HMAC session + private disk storage adapter for offline local development and automated testing).

## 2. Module Boundaries

- `src/lib/money/` — Authoritative integer-paise arithmetic, deterministic remainder splitting, Indian currency (`₹1,92,000`) formatting, CSV formula-injection neutralization.
- `src/lib/dates/` — Timezone-safe (`Asia/Kolkata`) calendar date arithmetic (`YYYY-MM-DD`), month-end anchor restoration (29th/30th/31st), 6-month lock-in dates, 1-month notice & 7-day tolerance arithmetic, Indian financial year bounds (Apr–Mar).
- `src/lib/validation/` — Zod v4 request schemas for onboarding, payments, electricity bills, notices, settlements, documents, complaints, expenses, maintenance, and settings.
- `src/server/authorization/` — Role (`OWNER` / `FAMILY`) and granular permission matrix (`UserPermission`), enforced independently on every route handler and server service.
- `src/server/services/` — Transactional domain services (`billing`, `payments`, `electricity`, `deposits`, `settlements`, `tenancy`, `documents`, `reports`, `notifications`, `audit`).
- `src/app/` — App Router pages, route handlers, PDF receipt/statement streaming endpoints, XLSX/CSV exports, and cron billing endpoint.

## 3. Core Business & Financial Invariants

1. **Money in integer paise**: Zero IEEE-754 floating-point arithmetic in financial calculations.
2. **Idempotent rent generation**: Partial unique index `(tenancyId, cycleIndex) WHERE chargeType = 'RENT' AND isReversed = false`.
3. **Exclusive active occupancy**: Partial unique indexes on `BedOccupancy` (`bedId WHERE endDate IS NULL`, `tenancyId WHERE endDate IS NULL`) and `Tenancy` (`tenantId WHERE status IN ('ACTIVE', 'NOTICE_SERVING')`).
4. **Immutable ledger**: Financial records (`BillingCharge`, `Payment`, `DepositTransaction`, `Receipt`, `AuditLog`) are never deleted; corrections happen via reversals, adjustments, or replacement entries.
5. **Deposits as liabilities**: Security deposits are tracked in `DepositTransaction` separately from rental revenue and operating expenses.
6. **Notice vs. full-month rent**: Valid/tolerated notice prorates the final cycle; missing/insufficient notice replaces the prorated charge with the full cycle rent (never added on top of prorated rent).
7. **Single checkout cleaning charge**: Partial unique index `(tenancyId) WHERE chargeType = 'CLEANING' AND isReversed = false` prevents duplicate ₹250 charges.
8. **Private document access**: Magic-byte validation via `file-type`, zero public URLs, short-lived signed URLs issued only after server-side RBAC check and audit logging.
