# Deployment, Private Storage, and Backup & Recovery Guide

## 1. Production Deployment (Vercel + Supabase)

1. **Create a Supabase Project** (Mumbai `ap-south-1` region recommended for Talegaon/Pune).
2. **Create Private Storage Bucket**:
   - In Supabase Storage, create a bucket named `tenant-documents`.
   - Keep **Public bucket** **OFF** (strictly private).
3. **Configure Environment Variables in Vercel**:
   - `DATABASE_URL` (Supabase Transaction Pooler connection string)
   - `DIRECT_URL` (Supabase Direct connection string for migrations)
   - `AUTH_PROVIDER="supabase"`
   - `STORAGE_PROVIDER="supabase"`
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only!)
   - `SUPABASE_STORAGE_BUCKET="tenant-documents"`
   - `APP_SECRET` (64-char random hex)
   - `CRON_SECRET` (32+ char random secret)
4. **Run Migrations & Production Seed**:
   ```bash
   npx prisma migrate deploy
   npm run db:seed
   OWNER_EMAIL="owner@example.com" OWNER_NAME="Owner" OWNER_PASSWORD="<strong-password>" npm run owner:bootstrap
   ```
5. **Configure Scheduled Billing**:
   - Set up a daily Vercel Cron or external scheduler hitting `POST /api/cron/billing` with `Authorization: Bearer <CRON_SECRET>`.

## 2. Backup & Recovery Strategy

### Database Backups
- **Supabase Managed Backups**: Free plans do not include automated daily backups; Supabase Pro provides automated daily backups (7-day retention) and optional Point-in-Time Recovery (PITR). Verify backup status in your Supabase Project Settings before relying on managed snapshots.
- **Independent Logical Backups (`pg_dump`)**: Run a weekly scheduled encrypted `pg_dump` using `DIRECT_URL` stored in a private offline/cloud vault:
  ```bash
  pg_dump "$DIRECT_URL" --format=custom --no-owner --file="cotledger-backup-$(date +%F).dump"
  ```
- **Authorized Financial Exports**: Owners can export CSV/XLSX reports (Outstanding, Payments, Expenses) from `/reports`.

### Database Restoration Procedure
1. Provision a clean PostgreSQL database (or test instance).
2. Restore using `pg_restore --clean --if-exists --dbname="$TARGET_DIRECT_URL" cotledger-backup-YYYY-MM-DD.dump`.
3. Verify table counts (`Property`, `Bed`, `Tenancy`, `BillingCharge`, `Payment`, `DepositTransaction`, `Settlement`) and run `npm run billing:run` to verify integrity.

### Private Document Recovery Strategy
- Supabase Storage objects reside in the `tenant-documents` bucket referenced by `TenantDocument.storagePath`.
- Periodically mirror the private bucket using Supabase CLI or S3-compatible sync to an encrypted offline backup drive.
- **Recovery Limitation**: Document rows (`TenantDocument`) without matching objects in the restored bucket cannot serve signed URLs until storage objects are restored to the identical `storagePath`.
