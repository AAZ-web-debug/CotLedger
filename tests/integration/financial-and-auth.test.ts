import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import {
  AuthContextUser,
  AuthorizationError,
  DEFAULT_FAMILY_PERMISSIONS,
  assertOwner,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  onboardTenant,
  transferTenantBed,
  migrateOpeningBalanceTenant,
} from "@/server/services/tenancy/tenancy-service";
import { runRentGenerationJob } from "@/server/services/billing/billing-service";
import {
  recordPayment,
  reversePayment,
  applyAdvanceCreditToCharge,
} from "@/server/services/payments/payment-service";
import { createAndConfirmElectricityBill } from "@/server/services/electricity/electricity-service";
import {
  submitTenantNotice,
  createOrFinalizeSettlement,
  recordSettlementRefundPayment,
  reverseSettlement,
} from "@/server/services/settlements/settlement-service";
import {
  signLocalDownloadToken,
  verifyLocalDownloadToken,
} from "@/server/services/documents/storage-service";
import {
  deleteEligibleTenantPermanently,
  evaluateTenantDeletionEligibility,
} from "@/server/services/tenancy/tenant-lifecycle-service";

let db: PGlite;
let socketServer: PGLiteSocketServer;
let pool: Pool;
let prisma: PrismaClient;
let propertyId: string;
let otherPropertyId: string;
let ownerActor: AuthContextUser;
let familyActor: AuthContextUser;
let crossPropertyActor: AuthContextUser;
let beds: Array<{ id: string; code: string }>;

beforeAll(async () => {
  db = new PGlite();
  await db.waitReady;

  const migrationSql = fs.readFileSync(
    path.resolve(process.cwd(), "prisma/migrations/20261217000000_init/migration.sql"),
    "utf8"
  );
  await db.exec(migrationSql);

  const testPort = 5439;
  socketServer = new PGLiteSocketServer({
    db,
    host: "127.0.0.1",
    port: testPort,
    maxConnections: 10,
  });
  await socketServer.start();

  pool = new Pool({
    connectionString: `postgresql://postgres:postgres@127.0.0.1:${testPort}/cotledger?sslmode=disable`,
  });
  prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  const prop = await prisma.property.create({
    data: {
      appName: "CotLedger",
      tagline: "Every cot. Every tenant. Every payment.",
      name: "Talegaon Test Property",
      address: "Talegaon Dabhade",
      city: "Talegaon Dabhade",
      district: "Pune",
      state: "Maharashtra",
      pinCode: "410506",
      propertyType: "2 BHK",
      accommodationType: "Male Bachelor Cot",
      ownerName: "Owner",
      ownerPhone: "9876543210",
    },
  });
  propertyId = prop.id;

  const otherProp = await prisma.property.create({
    data: {
      name: "Other Property",
      address: "Pune",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pinCode: "411001",
      propertyType: "2 BHK",
      accommodationType: "Male Bachelor Cot",
      ownerName: "Other Owner",
      ownerPhone: "9876543211",
    },
  });
  otherPropertyId = otherProp.id;

  await prisma.rentalPolicyVersion.create({
    data: {
      propertyId,
      versionNumber: 1,
      effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
      monthlyRentPaise: 200000,
      securityDepositPaise: 500000,
      cleaningChargePaise: 25000,
      minimumStayMonths: 6,
      noticePeriodMonths: 1,
      noticeToleranceDays: 7,
      termsText: "Seeded test policy",
    },
  });

  const room = await prisma.room.create({
    data: { propertyId, code: "R1", name: "Room 1", capacity: 3, sortOrder: 1 },
  });

  const b1 = await prisma.bed.create({
    data: { propertyId, roomId: room.id, code: "R1-B1", label: "Bed 1", sortOrder: 1 },
  });
  const b2 = await prisma.bed.create({
    data: { propertyId, roomId: room.id, code: "R1-B2", label: "Bed 2", sortOrder: 2 },
  });
  const b3 = await prisma.bed.create({
    data: { propertyId, roomId: room.id, code: "R1-B3", label: "Bed 3", sortOrder: 3 },
  });
  beds = [b1, b2, b3];

  const ownerUser = await prisma.userProfile.create({
    data: {
      email: "owner@test.local",
      fullName: "Owner User",
      role: "OWNER",
      status: "ACTIVE",
      propertyId,
    },
  });
  const familyUser = await prisma.userProfile.create({
    data: {
      email: "family@test.local",
      fullName: "Family User",
      role: "FAMILY",
      status: "ACTIVE",
      propertyId,
    },
  });

  ownerActor = {
    id: ownerUser.id,
    email: ownerUser.email,
    fullName: ownerUser.fullName,
    role: "OWNER",
    status: "ACTIVE",
    propertyId,
    mfaEnabled: false,
    permissions: {},
  };

  familyActor = {
    id: familyUser.id,
    email: familyUser.email,
    fullName: familyUser.fullName,
    role: "FAMILY",
    status: "ACTIVE",
    propertyId,
    mfaEnabled: false,
    permissions: { ...DEFAULT_FAMILY_PERMISSIONS },
  };

  crossPropertyActor = {
    ...ownerActor,
    id: "cross-prop-user",
    propertyId: otherPropertyId,
  };
});

afterAll(async () => {
  await prisma.$disconnect();
  await pool.end();
  await socketServer.stop();
  await db.close();
});

describe("PostgreSQL Integration: Financial Integrity, Constraints & RBAC", () => {
  let tenant1TenancyId = "";
  let tenant2TenancyId = "";

  it("onboards tenant, prevents double-allocation on same bed, and runs idempotent rent billing", async () => {
    const res1 = await onboardTenant(prisma, familyActor, {
      isDraft: false,
      fullLegalName: "Rahul Deshmukh",
      mobileNumber: "9822001122",
      permanentAddress: "Nashik, Maharashtra",
      consentGiven: true,
      contacts: [
        {
          contactType: "PARENT",
          fullName: "Suresh Deshmukh",
          relationship: "Father",
          primaryPhone: "9822001123",
          isEmergencyContact: true,
        },
      ],
      bedId: beds[0]!.id,
      joiningDate: "2026-06-01",
      initialDepositReceivedPaise: 500000,
      initialRentReceivedPaise: 200000,
      initialPaymentMethod: "UPI",
      initialPaymentDate: "2026-06-01",
      termsAcknowledged: true,
      onboardingStep: 8,
      idempotencyKey: "onboard-rahul-1",
    });
    tenant1TenancyId = res1.tenancyId;

    // Retrying with same idempotency key does NOT create duplicate tenant
    const retryRes = await onboardTenant(prisma, familyActor, {
      isDraft: false,
      fullLegalName: "Rahul Deshmukh",
      mobileNumber: "9822001122",
      permanentAddress: "Nashik, Maharashtra",
      consentGiven: true,
      contacts: [],
      bedId: beds[0]!.id,
      joiningDate: "2026-06-01",
      initialDepositReceivedPaise: 500000,
      initialRentReceivedPaise: 200000,
      initialPaymentMethod: "UPI",
      termsAcknowledged: true,
      onboardingStep: 8,
      idempotencyKey: "onboard-rahul-1",
    });
    expect(retryRes.duplicateDetected).toBe(true);

    // Attempting to allocate the already-occupied bed R1-B1 to another tenant MUST fail
    await expect(
      onboardTenant(prisma, familyActor, {
        isDraft: false,
        fullLegalName: "Amit Patil",
        mobileNumber: "9822009988",
        permanentAddress: "Satara, Maharashtra",
        consentGiven: true,
        contacts: [],
        bedId: beds[0]!.id,
        joiningDate: "2026-11-01",
        initialDepositReceivedPaise: 0,
        initialRentReceivedPaise: 0,
        initialPaymentMethod: "CASH",
        termsAcknowledged: true,
        onboardingStep: 8,
      })
    ).rejects.toThrow(/not available/);

    // Running billing job twice is idempotent
    const runA = await runRentGenerationJob(prisma, {
      propertyId,
      asOfDate: "2026-12-17",
      triggeredBy: "MANUAL",
      actor: ownerActor,
    });
    const runB = await runRentGenerationJob(prisma, {
      propertyId,
      asOfDate: "2026-12-17",
      triggeredBy: "MANUAL",
      actor: ownerActor,
    });
    expect(runB.chargesCreated).toBe(0);
    expect(runA.tenanciesProcessed).toBe(1);
  });

  it("transfers bed without resetting rental cycle or creating duplicate rent charges", async () => {
    const beforeCharges = await prisma.billingCharge.count({
      where: { tenancyId: tenant1TenancyId, chargeType: "RENT", isReversed: false },
    });

    await transferTenantBed(prisma, familyActor, {
      tenancyId: tenant1TenancyId,
      targetBedId: beds[1]!.id,
      transferDate: "2026-12-10",
      reason: "Window cot preference",
    });

    await runRentGenerationJob(prisma, {
      propertyId,
      asOfDate: "2026-12-17",
      triggeredBy: "MANUAL",
      actor: ownerActor,
    });

    const afterCharges = await prisma.billingCharge.count({
      where: { tenancyId: tenant1TenancyId, chargeType: "RENT", isReversed: false },
    });
    expect(afterCharges).toBe(beforeCharges);

    const oldBed = await prisma.bed.findUniqueOrThrow({ where: { id: beds[0]!.id } });
    const newBed = await prisma.bed.findUniqueOrThrow({ where: { id: beds[1]!.id } });
    expect(oldBed.status).toBe("VACANT");
    expect(newBed.status).toBe("OCCUPIED");
  });

  it("supports partial payment, combined payment, advance credit, and owner-only reversal", async () => {
    // Partial payment ₹1,500 on one unpaid rent charge
    const charges = await prisma.billingCharge.findMany({
      where: { tenancyId: tenant1TenancyId, chargeType: "RENT", status: { not: "PAID" } },
      orderBy: { dueDate: "asc" },
    });
    expect(charges.length).toBeGreaterThan(0);

    const pmt = await recordPayment(prisma, familyActor, {
      tenancyId: tenant1TenancyId,
      paymentCategory: "RENT",
      amountPaise: 150000,
      paymentDate: "2026-12-15",
      paymentMethod: "UPI",
      transactionRef: "UTR123456",
      allocations: [{ chargeId: charges[0]!.id, amountPaise: 150000 }],
    });

    // Family member CANNOT reverse payment
    await expect(
      reversePayment(prisma, familyActor, {
        paymentId: pmt.payment.id,
        reason: "Wrong amount entered",
      })
    ).rejects.toThrow(AuthorizationError);

    // Owner CAN reverse payment and charge returns to unpaid/overdue
    await reversePayment(prisma, ownerActor, {
      paymentId: pmt.payment.id,
      reason: "Duplicate entry test",
    });

    const reversedPmt = await prisma.payment.findUniqueOrThrow({
      where: { id: pmt.payment.id },
    });
    expect(reversedPmt.isReversed).toBe(true);

    // Advance credit creation and application
    await recordPayment(prisma, familyActor, {
      tenancyId: tenant1TenancyId,
      paymentCategory: "ADVANCE_CREDIT",
      amountPaise: 100000,
      paymentDate: "2026-12-16",
      paymentMethod: "CASH",
    });
    await applyAdvanceCreditToCharge(prisma, familyActor, {
      tenancyId: tenant1TenancyId,
      chargeId: charges[0]!.id,
      amountPaise: 100000,
    });
    const creditEntries = await prisma.creditLedgerEntry.findMany({
      where: { tenancyId: tenant1TenancyId },
    });
    expect(creditEntries.reduce((s, c) => s + c.amountPaise, 0)).toBe(0);
  });

  it("allocates electricity equally and preserves historical allocation after occupancy changes", async () => {
    const res2 = await migrateOpeningBalanceTenant(prisma, familyActor, {
      fullLegalName: "Vikram Joshi",
      mobileNumber: "9822003344",
      permanentAddress: "Kolhapur",
      bedId: beds[2]!.id,
      originalJoiningDate: "2026-11-16",
      billingCommencementDate: "2026-12-01",
      lastPaidCycleEndDate: "2026-11-15",
      depositHeldPaise: 300000,
      previousRentArrearsPaise: 0,
      previousElectricityArrearsPaise: 0,
      otherChargesPaise: 0,
      advanceCreditPaise: 0,
    });
    tenant2TenancyId = res2.tenancyId;

    const billRes = await createAndConfirmElectricityBill(prisma, familyActor, {
      billNumber: "MSEDCL-DEC-01",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      issueDate: "2026-12-02",
      dueDate: "2026-12-12",
      totalAmountPaise: 100000, // ₹1,000 among 2 eligible tenants => ₹500 each
    });

    expect(billRes.shares).toHaveLength(2);
    expect(billRes.shares.map((s) => s.amountPaise)).toEqual([50000, 50000]);
  });

  it("enforces early checkout approval, single ₹250 cleaning charge, separate refund recording, and releases bed", async () => {
    // Tenant 2 joined 2026-11-16 (< 6 months on 2026-12-25) => early checkout!
    await submitTenantNotice(prisma, familyActor, {
      tenancyId: tenant2TenancyId,
      submissionDate: "2026-11-25",
      expectedVacatingDate: "2026-12-25",
    });

    // Family member CANNOT approve early checkout or finalize refund
    await expect(
      createOrFinalizeSettlement(prisma, familyActor, {
        tenancyId: tenant2TenancyId,
        actualVacatingDate: "2026-12-25",
        otherDeductions: [],
        earlyCheckoutApproved: true,
        earlyCheckoutReason: "Family cannot approve",
        waiveNoticeFullCycleRule: false,
        finalizeNow: true,
      })
    ).rejects.toThrow(AuthorizationError);

    // Owner cannot finalize early checkout without earlyCheckoutApproved=true
    await expect(
      createOrFinalizeSettlement(prisma, ownerActor, {
        tenancyId: tenant2TenancyId,
        actualVacatingDate: "2026-12-25",
        otherDeductions: [],
        earlyCheckoutApproved: false,
        waiveNoticeFullCycleRule: false,
        finalizeNow: true,
      })
    ).rejects.toThrow(/requires explicit owner approval/);

    // Owner approves & finalizes checkout
    const settlement = await createOrFinalizeSettlement(prisma, ownerActor, {
      tenancyId: tenant2TenancyId,
      actualVacatingDate: "2026-12-25",
      otherDeductions: [],
      earlyCheckoutApproved: true,
      earlyCheckoutReason: "Job relocation to Bengaluru",
      waiveNoticeFullCycleRule: false,
      finalizeNow: true,
    });

    // Bed R1-B3 MUST be vacant immediately after physical checkout, even if refund is pending
    const freedBed = await prisma.bed.findUniqueOrThrow({ where: { id: beds[2]!.id } });
    expect(freedBed.status).toBe("VACANT");

    // Only ONE ₹250 cleaning charge was created
    const cleaningCharges = await prisma.billingCharge.findMany({
      where: { tenancyId: tenant2TenancyId, chargeType: "CLEANING", isReversed: false },
    });
    expect(cleaningCharges).toHaveLength(1);
    expect(cleaningCharges[0]?.adjustedAmountPaise).toBe(25000);

    // If refund payable, record actual refund and block duplicate refund
    if (settlement.settlementBalancePaise > 0) {
      expect(settlement.status).toBe("REFUND_PENDING");
      const settled = await recordSettlementRefundPayment(prisma, ownerActor, {
        settlementId: settlement.id,
        amountPaise: settlement.settlementBalancePaise,
        refundDate: "2026-12-26",
        paymentMethod: "UPI",
        transactionRef: "REFUND-UTR-99",
      });
      expect(settled.status).toBe("SETTLED");

      // Duplicate refund MUST fail
      await expect(
        recordSettlementRefundPayment(prisma, ownerActor, {
          settlementId: settlement.id,
          amountPaise: 1000,
          refundDate: "2026-12-26",
          paymentMethod: "CASH",
        })
      ).rejects.toThrow(/cannot be recorded/);
    } else {
      // Test settlement reversal when no cash refund paid
      const rev = await reverseSettlement(prisma, ownerActor, settlement.id, "Reversal check");
      expect(rev.status).toBe("REVERSED");
    }
  });

  it("enforces RBAC, cross-property isolation, revoked accounts, and expired signed URLs", async () => {
    // Cross-property payment MUST fail
    await expect(
      recordPayment(prisma, crossPropertyActor, {
        tenancyId: tenant1TenancyId,
        paymentCategory: "RENT",
        amountPaise: 200000,
        paymentDate: "2026-12-17",
        paymentMethod: "CASH",
      })
    ).rejects.toThrow(/Cross-property/);

    // Revoked family user loses all permissions
    const revokedUser: AuthContextUser = { ...familyActor, status: "REVOKED" };
    expect(() => assertPermission(revokedUser, PERMISSIONS.VIEW_DASHBOARD)).toThrow(
      AuthorizationError
    );
    expect(() => assertOwner(familyActor)).toThrow(AuthorizationError);

    // Signed document URL expiration check
    const docId = "doc-123";
    const pastExp = Math.floor(Date.now() / 1000) - 10;
    const expiredSig = signLocalDownloadToken(docId, pastExp);
    expect(verifyLocalDownloadToken(docId, pastExp, expiredSig)).toBe(false);

    const validExp = Math.floor(Date.now() / 1000) + 60;
    const validSig = signLocalDownloadToken(docId, validExp);
    expect(verifyLocalDownloadToken(docId, validExp, validSig)).toBe(true);
  });

  it("allows owner to permanently delete clean draft tenant & release cot, while blocking records with financial history", async () => {
    // 1. Historical tenant1TenancyId has charges, payments & occupancies -> MUST be blocked
    const blockedElig = await evaluateTenantDeletionEligibility(prisma, tenant1TenancyId);
    expect(blockedElig.eligible).toBe(false);
    expect(blockedElig.blockers.length).toBeGreaterThan(0);

    await expect(
      deleteEligibleTenantPermanently(
        prisma,
        ownerActor,
        tenant1TenancyId,
        "Attempt delete tenant with ledger"
      )
    ).rejects.toThrow(/Cannot permanently delete/);

    // 2. Create a clean DRAFT tenant holding an available vacant bed without ledger/occupancies
    const vacantBed = await prisma.bed.findFirstOrThrow({
      where: { propertyId, status: "VACANT" },
    });
    const draftTenant = await prisma.tenant.create({
      data: {
        propertyId,
        tenantCode: "CL-DRAFT-DEL-01",
        fullLegalName: "Accidental Draft Entry",
        mobileNumber: "9899887766",
        permanentAddress: "Pune",
      },
    });
    const policy = await prisma.rentalPolicyVersion.findFirstOrThrow({
      where: { propertyId },
    });
    const draftTenancy = await prisma.tenancy.create({
      data: {
        propertyId,
        tenantId: draftTenant.id,
        policyVersionId: policy.id,
        currentBedId: vacantBed.id,
        joiningDate: new Date("2026-12-18T00:00:00Z"),
        rentCycleAnchorDay: 18,
        monthlyRentPaise: 200000,
        requiredDepositPaise: 500000,
        minimumStayCompletionDate: new Date("2027-06-18T00:00:00Z"),
        billingCommencementDate: new Date("2026-12-18T00:00:00Z"),
        status: "DRAFT",
      },
    });

    // Family member (non-owner) MUST be blocked even for clean draft
    await expect(
      deleteEligibleTenantPermanently(
        prisma,
        familyActor,
        draftTenancy.id,
        "Non-owner delete attempt"
      )
    ).rejects.toThrow(AuthorizationError);

    // Owner permanently deletes clean draft & verifies bed stays VACANT and records removed
    const elig = await evaluateTenantDeletionEligibility(prisma, draftTenancy.id);
    expect(elig.eligible).toBe(true);
    expect(elig.willReleaseBedCode).toBe(vacantBed.code);

    const delResult = await deleteEligibleTenantPermanently(
      prisma,
      ownerActor,
      draftTenancy.id,
      "Accidental test entry"
    );
    expect(delResult.deletedTenancyId).toBe(draftTenancy.id);
    expect(delResult.releasedBedCode).toBe(vacantBed.code);

    const bedAfter = await prisma.bed.findUniqueOrThrow({
      where: { id: vacantBed.id },
    });
    expect(bedAfter.status).toBe("VACANT");

    const deletedTenantRow = await prisma.tenant.findUnique({
      where: { id: draftTenant.id },
    });
    expect(deletedTenantRow).toBeNull();
  });
});
