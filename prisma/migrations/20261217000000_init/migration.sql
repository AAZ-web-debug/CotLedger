-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'FAMILY');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('INVITED', 'ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('VACANT', 'OCCUPIED', 'RESERVED', 'UNDER_MAINTENANCE');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'CONVERTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContactType" AS ENUM ('PARENT', 'GUARDIAN', 'LOCAL_REFERENCE');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('MISSING', 'UPLOADED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TenancyStatus" AS ENUM ('DRAFT', 'UPCOMING', 'ACTIVE', 'NOTICE_SERVING', 'VACATED');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('PHOTOGRAPH', 'MASKED_AADHAAR', 'ALT_IDENTITY_PROOF', 'BIODATA', 'COMPANY_ID', 'EMPLOYMENT_VERIFICATION', 'RENTAL_AGREEMENT', 'POLICE_VERIFICATION', 'PAYMENT_PROOF', 'COMPLAINT_EVIDENCE', 'OTHER');

-- CreateEnum
CREATE TYPE "ChargeType" AS ENUM ('RENT', 'ELECTRICITY', 'CLEANING', 'DAMAGE', 'OPENING_RENT_ARREAR', 'OPENING_ELECTRICITY_ARREAR', 'OTHER');

-- CreateEnum
CREATE TYPE "ChargeStatus" AS ENUM ('UPCOMING', 'DUE_TODAY', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'ADJUSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "PaymentCategory" AS ENUM ('RENT', 'ELECTRICITY', 'SECURITY_DEPOSIT', 'OTHER_CHARGES', 'ADVANCE_CREDIT', 'COMBINED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "CreditEntryType" AS ENUM ('ADVANCE_CREATED', 'EXCESS_RENT_CREDIT', 'OPENING_ADVANCE', 'CREDIT_APPLIED', 'CREDIT_REFUNDED', 'CREDIT_REVERSED');

-- CreateEnum
CREATE TYPE "DepositTxnType" AS ENUM ('COLLECTION', 'OPENING_BALANCE', 'DEDUCTION', 'REFUND', 'ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "ReceiptType" AS ENUM ('PAYMENT', 'SECURITY_DEPOSIT', 'FINAL_SETTLEMENT');

-- CreateEnum
CREATE TYPE "ElectricityBillStatus" AS ENUM ('DRAFT', 'ALLOCATED', 'PARTIALLY_COLLECTED', 'FULLY_COLLECTED', 'ADJUSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('ELECTRICITY_PROVIDER', 'CLEANING', 'PLUMBING', 'ELECTRICAL_REPAIR', 'FURNITURE', 'MATTRESS_REPLACEMENT', 'SOCIETY_MAINTENANCE', 'PROPERTY_REPAIRS', 'INTERNET', 'WATER', 'OTHER');

-- CreateEnum
CREATE TYPE "NoticeStatus" AS ENUM ('NOTICE_ACTIVE', 'FULLY_COMPLIANT', 'WITHIN_TOLERANCE', 'INSUFFICIENT_NOTICE', 'WITHDRAWN', 'COMPLETED', 'OWNER_APPROVED_EXCEPTION');

-- CreateEnum
CREATE TYPE "NoticeCompliance" AS ENUM ('FULLY_COMPLIANT', 'WITHIN_TOLERANCE', 'INSUFFICIENT_NOTICE', 'NO_NOTICE', 'OWNER_EXCEPTION');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('DRAFT', 'PENDING_OWNER_APPROVAL', 'APPROVED', 'REFUND_PENDING', 'RECOVERY_PENDING', 'SETTLED', 'REVERSED');

-- CreateEnum
CREATE TYPE "SettlementLineItemType" AS ENUM ('DEPOSIT_HELD', 'FINAL_RENT', 'PREVIOUS_RENT', 'ELECTRICITY', 'CLEANING', 'DAMAGE_DEDUCTION', 'OTHER_CHARGE', 'EXCESS_RENT_CREDIT', 'ADVANCE_CREDIT', 'OWNER_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "ComplaintSource" AS ENUM ('ROOMMATE', 'SOCIETY', 'NEIGHBOUR', 'OWNER', 'FAMILY_MEMBER', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplaintCategory" AS ENUM ('NOISE', 'CLEANLINESS', 'MISCONDUCT', 'DAMAGE', 'SAFETY_CONCERN', 'SOCIETY_RULE_VIOLATION', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplaintSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'WARNING_ISSUED', 'RESOLVED', 'TERMINATION_REQUESTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "MaintenancePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('REPORTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InventoryCategory" AS ENUM ('BED', 'MATTRESS', 'FAN', 'CUPBOARD', 'APPLIANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "InventoryCondition" AS ENUM ('GOOD', 'FAIR', 'NEEDS_REPAIR', 'REPLACED');

-- CreateEnum
CREATE TYPE "ReminderType" AS ENUM ('UPCOMING_RENT', 'RENT_DUE_TODAY', 'OVERDUE_RENT', 'PENDING_ELECTRICITY', 'PENDING_DEPOSIT', 'MISSING_DOCUMENTS', 'NOTICE_PERIOD', 'UPCOMING_CHECKOUT', 'POST_CHECKOUT_BALANCE');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('GENERATED', 'WHATSAPP_OPENED', 'MANUALLY_CONFIRMED_SENT');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('RENT_UPCOMING', 'RENT_OVERDUE', 'UPCOMING_VACANCY', 'PENDING_APPROVAL', 'PENDING_REFUND', 'MISSING_DOCUMENT', 'FAILED_BILLING_JOB', 'CRITICAL_COMPLAINT');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" TEXT NOT NULL,
    "authUserId" TEXT,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'FAMILY',
    "status" "UserStatus" NOT NULL DEFAULT 'INVITED',
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "propertyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalCredential" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "mfaSecret" TEXT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPermission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InviteToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InviteToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowExpiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Property" (
    "id" TEXT NOT NULL,
    "appName" TEXT NOT NULL DEFAULT 'CotLedger',
    "tagline" TEXT NOT NULL DEFAULT 'Every cot. Every tenant. Every payment.',
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pinCode" TEXT NOT NULL,
    "propertyType" TEXT NOT NULL,
    "accommodationType" TEXT NOT NULL,
    "listingReference" TEXT,
    "ownerName" TEXT NOT NULL,
    "ownerPhone" TEXT NOT NULL,
    "ownerEmail" TEXT,
    "photoPath" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "dateFormat" TEXT NOT NULL DEFAULT 'DD MMM YYYY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Property_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentalPolicyVersion" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "monthlyRentPaise" INTEGER NOT NULL DEFAULT 200000,
    "securityDepositPaise" INTEGER NOT NULL DEFAULT 500000,
    "cleaningChargePaise" INTEGER NOT NULL DEFAULT 25000,
    "minimumStayMonths" INTEGER NOT NULL DEFAULT 6,
    "noticePeriodMonths" INTEGER NOT NULL DEFAULT 1,
    "noticeToleranceDays" INTEGER NOT NULL DEFAULT 7,
    "rentReminderLeadDays" INTEGER NOT NULL DEFAULT 5,
    "electricitySplitPolicy" TEXT NOT NULL DEFAULT 'EQUAL_OVERLAP',
    "monthEndAnchorPolicy" TEXT NOT NULL DEFAULT 'RESTORE_ANCHOR',
    "paymentAllocationPolicy" TEXT NOT NULL DEFAULT 'OLDEST_FIRST',
    "mandatoryDocuments" TEXT[] DEFAULT ARRAY['PHOTOGRAPH', 'MASKED_AADHAAR', 'COMPANY_ID']::TEXT[],
    "allowedMimeTypes" TEXT[] DEFAULT ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::TEXT[],
    "maxUploadBytes" INTEGER NOT NULL DEFAULT 5242880,
    "documentRetentionDays" INTEGER NOT NULL DEFAULT 365,
    "termsText" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "RentalPolicyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bed" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'VACANT',
    "maintenanceNotes" TEXT,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BedReservation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "tenantId" TEXT,
    "applicantName" TEXT NOT NULL,
    "applicantPhone" TEXT NOT NULL,
    "expectedJoiningDate" DATE NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BedReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenantCode" TEXT NOT NULL,
    "fullLegalName" TEXT NOT NULL,
    "preferredName" TEXT,
    "photoPath" TEXT,
    "dateOfBirth" DATE,
    "mobileNumber" TEXT NOT NULL,
    "altMobileNumber" TEXT,
    "email" TEXT,
    "permanentAddress" TEXT NOT NULL,
    "hometown" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pinCode" TEXT,
    "occupation" TEXT,
    "personalNotes" TEXT,
    "consentGiven" BOOLEAN NOT NULL DEFAULT false,
    "consentTimestamp" TIMESTAMP(3),
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantEmployment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "companyName" TEXT,
    "employeeId" TEXT,
    "designation" TEXT,
    "officeAddress" TEXT,
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "TenantEmployment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantContact" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactType" "ContactType" NOT NULL,
    "fullName" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "primaryPhone" TEXT NOT NULL,
    "secondaryPhone" TEXT,
    "address" TEXT,
    "isEmergencyContact" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tenancy" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "currentBedId" TEXT,
    "status" "TenancyStatus" NOT NULL DEFAULT 'DRAFT',
    "joiningDate" DATE NOT NULL,
    "rentCycleAnchorDay" INTEGER NOT NULL,
    "monthlyRentPaise" INTEGER NOT NULL,
    "requiredDepositPaise" INTEGER NOT NULL,
    "minimumStayCompletionDate" DATE NOT NULL,
    "billingCommencementDate" DATE NOT NULL,
    "isMigratedOpeningBalance" BOOLEAN NOT NULL DEFAULT false,
    "lastPaidCycleEndDate" DATE,
    "expectedVacatingDate" DATE,
    "actualVacatingDate" DATE,
    "termsAcknowledgedAt" TIMESTAMP(3),
    "termsAckMethod" TEXT,
    "signedAgreementDocId" TEXT,
    "onboardingStep" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BedOccupancy" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "transferReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BedOccupancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingChecklist" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "personalDetailsDone" BOOLEAN NOT NULL DEFAULT false,
    "photoUploaded" BOOLEAN NOT NULL DEFAULT false,
    "identityVerified" BOOLEAN NOT NULL DEFAULT false,
    "biodataCollected" BOOLEAN NOT NULL DEFAULT false,
    "companyIdVerified" BOOLEAN NOT NULL DEFAULT false,
    "parentContactCollected" BOOLEAN NOT NULL DEFAULT false,
    "localReferenceCollected" BOOLEAN NOT NULL DEFAULT false,
    "depositRecorded" BOOLEAN NOT NULL DEFAULT false,
    "firstRentRecorded" BOOLEAN NOT NULL DEFAULT false,
    "bedAllocated" BOOLEAN NOT NULL DEFAULT false,
    "termsAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "policeVerificationDone" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantDocument" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tenancyId" TEXT,
    "category" "DocumentCategory" NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "maskedReference" TEXT,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'UPLOADED',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "expiryDate" DATE,
    "retentionDeleteAfter" DATE,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "notes" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentalRateHistory" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "monthlyRentPaise" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalRateHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingCharge" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "chargeType" "ChargeType" NOT NULL,
    "cycleIndex" INTEGER,
    "periodStart" DATE,
    "periodEndExclusive" DATE,
    "dueDate" DATE NOT NULL,
    "originalAmountPaise" INTEGER NOT NULL,
    "adjustedAmountPaise" INTEGER NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'UNPAID',
    "description" TEXT NOT NULL,
    "electricityAllocationId" TEXT,
    "settlementId" TEXT,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargeAdjustment" (
    "id" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "deltaPaise" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChargeAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "paymentCategory" "PaymentCategory" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paymentDate" DATE NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "transactionRef" TEXT,
    "proofDocId" TEXT,
    "notes" TEXT,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "reversedAt" TIMESTAMP(3),
    "reversedById" TEXT,
    "reversalReason" TEXT,
    "replacesPaymentId" TEXT,
    "idempotencyKey" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditLedgerEntry" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "sourcePaymentId" TEXT,
    "appliedToChargeId" TEXT,
    "settlementId" TEXT,
    "entryType" "CreditEntryType" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepositTransaction" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "paymentId" TEXT,
    "settlementId" TEXT,
    "txnType" "DepositTxnType" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paymentMethod" "PaymentMethod",
    "transactionRef" TEXT,
    "txnDate" DATE NOT NULL,
    "reason" TEXT,
    "approvedById" TEXT,
    "recordedById" TEXT,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DepositTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "receiptType" "ReceiptType" NOT NULL,
    "paymentId" TEXT,
    "settlementId" TEXT,
    "tenancyId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "reversedReason" TEXT,
    "generatedById" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectricityBill" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "billNumber" TEXT,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "totalAmountPaise" INTEGER NOT NULL,
    "meterReading" TEXT,
    "unitsConsumed" INTEGER,
    "billDocId" TEXT,
    "notes" TEXT,
    "status" "ElectricityBillStatus" NOT NULL DEFAULT 'DRAFT',
    "providerPaid" BOOLEAN NOT NULL DEFAULT false,
    "providerPaidDate" DATE,
    "providerPaymentRef" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElectricityBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElectricityBillAllocation" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "eligibilityReason" TEXT NOT NULL,
    "isOwnerAdjusted" BOOLEAN NOT NULL DEFAULT false,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElectricityBillAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpeningBalance" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "originalJoiningDate" DATE NOT NULL,
    "billingCommencementDate" DATE NOT NULL,
    "lastPaidCycleEndDate" DATE,
    "depositHeldPaise" INTEGER NOT NULL DEFAULT 0,
    "previousRentArrearsPaise" INTEGER NOT NULL DEFAULT 0,
    "previousElectricityArrearsPaise" INTEGER NOT NULL DEFAULT 0,
    "otherChargesPaise" INTEGER NOT NULL DEFAULT 0,
    "advanceCreditPaise" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpeningBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "expenseDate" DATE NOT NULL,
    "vendor" TEXT,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "invoiceDocId" TEXT,
    "electricityBillId" TEXT,
    "notes" TEXT,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "submissionDate" DATE NOT NULL,
    "expectedVacatingDate" DATE NOT NULL,
    "fullyCompliantDate" DATE NOT NULL,
    "earliestToleratedDate" DATE NOT NULL,
    "actualVacatingDate" DATE,
    "status" "NoticeStatus" NOT NULL DEFAULT 'NOTICE_ACTIVE',
    "evidenceDocId" TEXT,
    "notes" TEXT,
    "withdrawnReason" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "noticeId" TEXT,
    "actualVacatingDate" DATE NOT NULL,
    "lastChargeableDate" DATE NOT NULL,
    "finalCycleStart" DATE NOT NULL,
    "finalCycleEndExclusive" DATE NOT NULL,
    "chargeableDays" INTEGER NOT NULL,
    "totalCycleDays" INTEGER NOT NULL,
    "noticeCompliance" "NoticeCompliance" NOT NULL,
    "lockInCompliant" BOOLEAN NOT NULL,
    "earlyCheckoutApproved" BOOLEAN NOT NULL DEFAULT false,
    "earlyCheckoutApprovedById" TEXT,
    "earlyCheckoutApprovedAt" TIMESTAMP(3),
    "earlyCheckoutReason" TEXT,
    "status" "SettlementStatus" NOT NULL DEFAULT 'DRAFT',
    "availableDepositPaise" INTEGER NOT NULL,
    "calculatedFinalRentPaise" INTEGER NOT NULL,
    "overriddenFinalRentPaise" INTEGER,
    "previousRentArrearsPaise" INTEGER NOT NULL,
    "pendingElectricityPaise" INTEGER NOT NULL,
    "provisionalElectricityPaise" INTEGER NOT NULL DEFAULT 0,
    "cleaningChargePaise" INTEGER NOT NULL,
    "overriddenCleaningPaise" INTEGER,
    "otherDeductionsPaise" INTEGER NOT NULL DEFAULT 0,
    "eligibleCreditsPaise" INTEGER NOT NULL DEFAULT 0,
    "settlementBalancePaise" INTEGER NOT NULL,
    "overrideReason" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "actualRefundPaidPaise" INTEGER NOT NULL DEFAULT 0,
    "refundPaidDate" DATE,
    "refundPaymentMethod" "PaymentMethod",
    "refundTransactionRef" TEXT,
    "refundRecordedById" TEXT,
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementLineItem" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "itemType" "SettlementLineItemType" NOT NULL,
    "label" TEXT NOT NULL,
    "calculatedAmountPaise" INTEGER NOT NULL,
    "finalAmountPaise" INTEGER NOT NULL,
    "notes" TEXT,
    "evidenceDocId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SettlementLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "complaintDate" DATE NOT NULL,
    "source" "ComplaintSource" NOT NULL,
    "category" "ComplaintCategory" NOT NULL,
    "severity" "ComplaintSeverity" NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceDocId" TEXT,
    "reportedById" TEXT,
    "assignedReviewerId" TEXT,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "actionTaken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceRequest" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT,
    "bedId" TEXT,
    "issueDescription" TEXT NOT NULL,
    "reportedDate" DATE NOT NULL,
    "priority" "MaintenancePriority" NOT NULL DEFAULT 'MEDIUM',
    "assignedTo" TEXT,
    "estimatedCostPaise" INTEGER,
    "actualCostPaise" INTEGER,
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'REPORTED',
    "completionDate" DATE,
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "roomId" TEXT,
    "bedId" TEXT,
    "category" "InventoryCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "assetTag" TEXT,
    "condition" "InventoryCondition" NOT NULL DEFAULT 'GOOD',
    "purchaseDate" DATE,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "reminderType" "ReminderType" NOT NULL,
    "recipientPhone" TEXT NOT NULL,
    "messageText" TEXT NOT NULL,
    "whatsappUrl" TEXT NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'GENERATED',
    "generatedById" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "actionUrl" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT,
    "actorId" TEXT,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "previousValues" JSONB,
    "newValues" JSONB,
    "reason" TEXT,
    "approvalRef" TEXT,
    "correlationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledJobRun" (
    "id" TEXT NOT NULL,
    "jobName" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "chargesCreated" INTEGER NOT NULL DEFAULT 0,
    "tenanciesProcessed" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "triggeredBy" TEXT NOT NULL DEFAULT 'CRON',

    CONSTRAINT "ScheduledJobRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "responseJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_authUserId_key" ON "UserProfile"("authUserId");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_email_key" ON "UserProfile"("email");

-- CreateIndex
CREATE UNIQUE INDEX "LocalCredential_userId_key" ON "LocalCredential"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");

-- CreateIndex
CREATE INDEX "UserSession_userId_revokedAt_idx" ON "UserSession"("userId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserPermission_userId_permission_key" ON "UserPermission"("userId", "permission");

-- CreateIndex
CREATE UNIQUE INDEX "InviteToken_tokenHash_key" ON "InviteToken"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "RentalPolicyVersion_propertyId_versionNumber_key" ON "RentalPolicyVersion"("propertyId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Room_propertyId_code_key" ON "Room"("propertyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_code_key" ON "Bed"("code");

-- CreateIndex
CREATE INDEX "BedReservation_bedId_status_idx" ON "BedReservation"("bedId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_tenantCode_key" ON "Tenant"("tenantCode");

-- CreateIndex
CREATE INDEX "Tenant_propertyId_isArchived_idx" ON "Tenant"("propertyId", "isArchived");

-- CreateIndex
CREATE INDEX "Tenant_mobileNumber_idx" ON "Tenant"("mobileNumber");

-- CreateIndex
CREATE UNIQUE INDEX "TenantEmployment_tenantId_key" ON "TenantEmployment"("tenantId");

-- CreateIndex
CREATE INDEX "TenantContact_tenantId_idx" ON "TenantContact"("tenantId");

-- CreateIndex
CREATE INDEX "Tenancy_propertyId_status_idx" ON "Tenancy"("propertyId", "status");

-- CreateIndex
CREATE INDEX "Tenancy_tenantId_idx" ON "Tenancy"("tenantId");

-- CreateIndex
CREATE INDEX "BedOccupancy_tenancyId_endDate_idx" ON "BedOccupancy"("tenancyId", "endDate");

-- CreateIndex
CREATE INDEX "BedOccupancy_bedId_endDate_idx" ON "BedOccupancy"("bedId", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingChecklist_tenancyId_key" ON "OnboardingChecklist"("tenancyId");

-- CreateIndex
CREATE INDEX "TenantDocument_tenantId_category_deletedAt_idx" ON "TenantDocument"("tenantId", "category", "deletedAt");

-- CreateIndex
CREATE INDEX "RentalRateHistory_tenancyId_effectiveFrom_idx" ON "RentalRateHistory"("tenancyId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "BillingCharge_electricityAllocationId_key" ON "BillingCharge"("electricityAllocationId");

-- CreateIndex
CREATE INDEX "BillingCharge_propertyId_dueDate_status_idx" ON "BillingCharge"("propertyId", "dueDate", "status");

-- CreateIndex
CREATE INDEX "BillingCharge_tenancyId_chargeType_status_idx" ON "BillingCharge"("tenancyId", "chargeType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Payment_propertyId_paymentDate_idx" ON "Payment"("propertyId", "paymentDate");

-- CreateIndex
CREATE INDEX "Payment_tenancyId_isReversed_idx" ON "Payment"("tenancyId", "isReversed");

-- CreateIndex
CREATE INDEX "PaymentAllocation_chargeId_isReversed_idx" ON "PaymentAllocation"("chargeId", "isReversed");

-- CreateIndex
CREATE INDEX "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "CreditLedgerEntry_tenancyId_idx" ON "CreditLedgerEntry"("tenancyId");

-- CreateIndex
CREATE INDEX "DepositTransaction_tenancyId_isReversed_idx" ON "DepositTransaction"("tenancyId", "isReversed");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_receiptNumber_key" ON "Receipt"("receiptNumber");

-- CreateIndex
CREATE INDEX "ElectricityBill_propertyId_periodStart_periodEnd_idx" ON "ElectricityBill"("propertyId", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "ElectricityBillAllocation_billId_isReversed_idx" ON "ElectricityBillAllocation"("billId", "isReversed");

-- CreateIndex
CREATE UNIQUE INDEX "OpeningBalance_tenancyId_key" ON "OpeningBalance"("tenancyId");

-- CreateIndex
CREATE INDEX "Expense_propertyId_expenseDate_category_idx" ON "Expense"("propertyId", "expenseDate", "category");

-- CreateIndex
CREATE INDEX "Notice_tenancyId_status_idx" ON "Notice"("tenancyId", "status");

-- CreateIndex
CREATE INDEX "Settlement_propertyId_status_idx" ON "Settlement"("propertyId", "status");

-- CreateIndex
CREATE INDEX "Settlement_tenancyId_idx" ON "Settlement"("tenancyId");

-- CreateIndex
CREATE INDEX "Complaint_propertyId_status_idx" ON "Complaint"("propertyId", "status");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_propertyId_status_idx" ON "MaintenanceRequest"("propertyId", "status");

-- CreateIndex
CREATE INDEX "Reminder_propertyId_generatedAt_idx" ON "Reminder"("propertyId", "generatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_eventKey_key" ON "Notification"("eventKey");

-- CreateIndex
CREATE INDEX "Notification_propertyId_isRead_createdAt_idx" ON "Notification"("propertyId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_propertyId_createdAt_idx" ON "AuditLog"("propertyId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "ScheduledJobRun_jobName_startedAt_idx" ON "ScheduledJobRun"("jobName", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_key_key" ON "IdempotencyRecord"("key");

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalCredential" ADD CONSTRAINT "LocalCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InviteToken" ADD CONSTRAINT "InviteToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalPolicyVersion" ADD CONSTRAINT "RentalPolicyVersion_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedReservation" ADD CONSTRAINT "BedReservation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedReservation" ADD CONSTRAINT "BedReservation_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedReservation" ADD CONSTRAINT "BedReservation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantEmployment" ADD CONSTRAINT "TenantEmployment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantContact" ADD CONSTRAINT "TenantContact_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tenancy" ADD CONSTRAINT "Tenancy_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tenancy" ADD CONSTRAINT "Tenancy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tenancy" ADD CONSTRAINT "Tenancy_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "RentalPolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tenancy" ADD CONSTRAINT "Tenancy_currentBedId_fkey" FOREIGN KEY ("currentBedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedOccupancy" ADD CONSTRAINT "BedOccupancy_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedOccupancy" ADD CONSTRAINT "BedOccupancy_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingChecklist" ADD CONSTRAINT "OnboardingChecklist_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantDocument" ADD CONSTRAINT "TenantDocument_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantDocument" ADD CONSTRAINT "TenantDocument_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantDocument" ADD CONSTRAINT "TenantDocument_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalRateHistory" ADD CONSTRAINT "RentalRateHistory_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCharge" ADD CONSTRAINT "BillingCharge_electricityAllocationId_fkey" FOREIGN KEY ("electricityAllocationId") REFERENCES "ElectricityBillAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargeAdjustment" ADD CONSTRAINT "ChargeAdjustment_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "BillingCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "BillingCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_sourcePaymentId_fkey" FOREIGN KEY ("sourcePaymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_appliedToChargeId_fkey" FOREIGN KEY ("appliedToChargeId") REFERENCES "BillingCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditLedgerEntry" ADD CONSTRAINT "CreditLedgerEntry_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositTransaction" ADD CONSTRAINT "DepositTransaction_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositTransaction" ADD CONSTRAINT "DepositTransaction_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositTransaction" ADD CONSTRAINT "DepositTransaction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositTransaction" ADD CONSTRAINT "DepositTransaction_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectricityBill" ADD CONSTRAINT "ElectricityBill_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectricityBillAllocation" ADD CONSTRAINT "ElectricityBillAllocation_billId_fkey" FOREIGN KEY ("billId") REFERENCES "ElectricityBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElectricityBillAllocation" ADD CONSTRAINT "ElectricityBillAllocation_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalance" ADD CONSTRAINT "OpeningBalance_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_electricityBillId_fkey" FOREIGN KEY ("electricityBillId") REFERENCES "ElectricityBill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "Notice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementLineItem" ADD CONSTRAINT "SettlementLineItem_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "UserProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Partial unique constraints for financial & occupancy integrity
CREATE UNIQUE INDEX IF NOT EXISTS "BedOccupancy_active_bed_unique" ON "BedOccupancy" ("bedId") WHERE "endDate" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "BedOccupancy_active_tenancy_unique" ON "BedOccupancy" ("tenancyId") WHERE "endDate" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Tenancy_active_tenant_unique" ON "Tenancy" ("tenantId") WHERE "status" IN ('ACTIVE', 'NOTICE_SERVING');
CREATE UNIQUE INDEX IF NOT EXISTS "BillingCharge_tenancy_rent_cycle_unique" ON "BillingCharge" ("tenancyId", "cycleIndex") WHERE "chargeType" = 'RENT' AND "isReversed" = false;
CREATE UNIQUE INDEX IF NOT EXISTS "BillingCharge_tenancy_cleaning_unique" ON "BillingCharge" ("tenancyId") WHERE "chargeType" = 'CLEANING' AND "isReversed" = false;
CREATE UNIQUE INDEX IF NOT EXISTS "ElectricityBillAllocation_bill_tenancy_unique" ON "ElectricityBillAllocation" ("billId", "tenancyId") WHERE "isReversed" = false;


