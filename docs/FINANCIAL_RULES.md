# Financial Calculation Rules & Domain Invariants

## 1. Monetary Storage & Precision
- All monetary figures are stored in PostgreSQL as **integer paise** (`100 paise = ₹1`).
- Zero IEEE-754 floating-point math is used for balances or allocations.
- Indian currency grouping (`₹1,92,000`, `₹16,000`, `₹2,000`) is enforced via `Intl.NumberFormat('en-IN')`.

## 2. Rental Cycle Engine (`src/lib/dates/calendar.ts`, `src/server/services/billing/`)
- Cycles are anchored to each tenant's original `joiningDate` (`rentCycleAnchorDay`).
- Month-end dates (`29`, `30`, `31`) restore the original anchor day whenever the target month supports it (e.g., `31 Jan` → `28 Feb` → `31 Mar` → `30 Apr` → `31 May`).
- First cycle is never prorated on join.
- Bed transfers, late payments, and advance payments never shift `rentCycleAnchorDay` or `minimumStayCompletionDate`.
- Re-running rent generation is idempotent via PostgreSQL partial unique index `(tenancyId, cycleIndex) WHERE chargeType = 'RENT' AND isReversed = false`.

## 3. Electricity Allocation (`src/server/services/electricity/`)
- Actual bills are split equally among all eligible tenancies whose stay overlaps `[periodStart, periodEnd]`.
- Vacant beds are never charged. Mid-cycle joiners/leavers receive an equal share (no daily proration).
- Remainder paise are distributed deterministically (`₹1,000 / 3 = [₹333.34, ₹333.33, ₹333.33]`), guaranteeing exact sum reconciliation.

## 4. Security Deposits & Outstanding Ledger
- Security deposits (`₹5,000` default) are refundable liabilities (`DepositTransaction`), never rental revenue.
- Deposit refunds are liability repayments, never operating expenses.
- `Pending Deposit = max(0, Required - Collected)`.
- `Available Deposit = Collected - Approved Deductions - Refunds + Valid Adjustments`.
- `Gross Outstanding = Unpaid Rent + Unpaid Electricity + Unpaid Other Charges`.
- `Net Recoverable Beyond Deposit = max(0, max(0, Gross Outstanding - Unapplied Credits) - Available Deposit)`.

## 5. Notice, Lock-In & Checkout Settlement (`src/server/services/settlements/`)
- **Minimum stay**: 6 calendar months from `joiningDate`. Early checkout requires explicit Owner approval and reason; no automatic deposit forfeiture.
- **Notice window**: `fullyCompliantDate = submissionDate + 1 calendar month`; `earliestToleratedDate = fullyCompliantDate - 7 days`. Evaluated against `actualVacatingDate`.
- **Final cycle rent**:
  - Valid / tolerated notice (or owner exception): `round(monthlyRent × chargeableDays / totalCycleDays)`.
  - Missing / insufficient notice: full `monthlyRent` replaces the prorated charge (never added on top of prorated rent).
- **Checkout cleaning**: ₹250 applied once per tenancy (`BillingCharge_tenancy_cleaning_unique` index prevents duplication).
- **Settlement balance**: `Available Deposit + Eligible Credits - Total Unpaid Operational Dues`. Positive = Refund Payable (`REFUND_PENDING` until actual cash/UPI payment is recorded as `SETTLED`); Negative = Additional Amount Recoverable (`RECOVERY_PENDING`).
