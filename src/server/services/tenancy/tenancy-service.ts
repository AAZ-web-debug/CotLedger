import crypto from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  AuthContextUser,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  getMinimumStayCompletionDate,
  localDateToUtcDate,
  LocalDateString,
  parseLocalDate,
  todayIST,
} from "@/lib/dates/calendar";
import { recordAuditLog } from "../audit/logger";
import { runRentGenerationJob } from "../billing/billing-service";
import { recordPayment } from "../payments/payment-service";

async function generateTenantCode(tx: Prisma.TransactionClient): Promise<string> {
  const count = await tx.tenant.count();
  const num = String(count + 1).padStart(4, "0");
  const suffix = crypto.randomBytes(1).toString("hex").toUpperCase();
  return `TEN-${num}-${suffix}`;
}

export interface OnboardingInput {
  tenancyId?: string;
  isDraft: boolean;
  fullLegalName: string;
  preferredName?: string | null;
  dateOfBirth?: LocalDateString | null;
  mobileNumber: string;
  altMobileNumber?: string | null;
  email?: string | null;
  permanentAddress: string;
  hometown?: string | null;
  city?: string | null;
  state?: string | null;
  pinCode?: string | null;
  occupation?: string | null;
  personalNotes?: string | null;
  consentGiven: boolean;
  companyName?: string | null;
  employeeId?: string | null;
  designation?: string | null;
  officeAddress?: string | null;
  contacts: Array<{
    contactType: "PARENT" | "GUARDIAN" | "LOCAL_REFERENCE";
    fullName: string;
    relationship: string;
    primaryPhone: string;
    secondaryPhone?: string | null;
    address?: string | null;
    isEmergencyContact: boolean;
  }>;
  bedId?: string | null;
  joiningDate: LocalDateString;
  monthlyRentPaise?: number;
  requiredDepositPaise?: number;
  initialDepositReceivedPaise: number;
  initialRentReceivedPaise: number;
  initialPaymentMethod: "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER";
  initialPaymentDate?: LocalDateString;
  initialPaymentRef?: string | null;
  termsAcknowledged: boolean;
  termsAckMethod?: string | null;
  onboardingStep: number;
  idempotencyKey?: string;
}

export async function onboardTenant(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: OnboardingInput
) {
  assertPermission(actor, PERMISSIONS.CREATE_TENANT);
  if (!input.isDraft && input.bedId) {
    assertPermission(actor, PERMISSIONS.ALLOCATE_BED);
  }

  const propertyId = actor.propertyId;

  const result = await prisma.$transaction(async (tx) => {
    if (input.idempotencyKey) {
      const existingIdem = await tx.idempotencyRecord.findUnique({
        where: { key: input.idempotencyKey },
      });
      if (existingIdem) {
        return {
          ...(existingIdem.responseJson as { tenantId: string; tenancyId: string }),
          duplicateDetected: true,
        };
      }
    }

    const latestPolicy = await tx.rentalPolicyVersion.findFirst({
      where: { propertyId },
      orderBy: { versionNumber: "desc" },
    });
    if (!latestPolicy) {
      throw new Error("No rental policy version configured for property");
    }

    const joiningParsed = parseLocalDate(input.joiningDate);
    const minStayDate = getMinimumStayCompletionDate(
      input.joiningDate,
      latestPolicy.minimumStayMonths
    );

    const monthlyRentPaise = input.monthlyRentPaise ?? latestPolicy.monthlyRentPaise;
    const requiredDepositPaise =
      input.requiredDepositPaise ?? latestPolicy.securityDepositPaise;

    if (!input.isDraft) {
      if (!input.bedId) {
        throw new Error("Bed selection is required to activate tenancy");
      }
      if (!input.consentGiven) {
        throw new Error("Tenant data collection consent is required");
      }
    }

    let targetBed = null;
    if (input.bedId) {
      targetBed = await tx.bed.findUniqueOrThrow({
        where: { id: input.bedId },
      });
      if (targetBed.propertyId !== propertyId) {
        throw new Error("Bed does not belong to this property");
      }
      if (!input.isDraft) {
        if (targetBed.status === "OCCUPIED" || targetBed.status === "UNDER_MAINTENANCE") {
          throw new Error(`Bed ${targetBed.code} is not available (status: ${targetBed.status})`);
        }
        const activeOccupancy = await tx.bedOccupancy.findFirst({
          where: { bedId: targetBed.id, endDate: null },
        });
        if (activeOccupancy) {
          throw new Error(`Bed ${targetBed.code} already has an active occupancy`);
        }
      }
    }

    let tenantId: string;
    let tenancyId: string;

    if (input.tenancyId) {
      const existingTenancy = await tx.tenancy.findUniqueOrThrow({
        where: { id: input.tenancyId },
      });
      if (existingTenancy.propertyId !== propertyId) {
        throw new Error("Cross-property access forbidden");
      }
      if (existingTenancy.status !== "DRAFT") {
        throw new Error("Only draft onboardings can be updated via onboarding wizard");
      }
      tenantId = existingTenancy.tenantId;
      tenancyId = existingTenancy.id;

      await tx.tenant.update({
        where: { id: tenantId },
        data: {
          fullLegalName: input.fullLegalName,
          preferredName: input.preferredName ?? null,
          dateOfBirth: input.dateOfBirth ? localDateToUtcDate(input.dateOfBirth) : null,
          mobileNumber: input.mobileNumber,
          altMobileNumber: input.altMobileNumber || null,
          email: input.email || null,
          permanentAddress: input.permanentAddress,
          hometown: input.hometown ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          pinCode: input.pinCode || null,
          occupation: input.occupation ?? null,
          personalNotes: input.personalNotes ?? null,
          consentGiven: input.consentGiven,
          consentTimestamp: input.consentGiven ? new Date() : null,
        },
      });

      await tx.tenantContact.deleteMany({ where: { tenantId } });
    } else {
      const tenantCode = await generateTenantCode(tx);
      const tenant = await tx.tenant.create({
        data: {
          propertyId,
          tenantCode,
          fullLegalName: input.fullLegalName,
          preferredName: input.preferredName ?? null,
          dateOfBirth: input.dateOfBirth ? localDateToUtcDate(input.dateOfBirth) : null,
          mobileNumber: input.mobileNumber,
          altMobileNumber: input.altMobileNumber || null,
          email: input.email || null,
          permanentAddress: input.permanentAddress,
          hometown: input.hometown ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          pinCode: input.pinCode || null,
          occupation: input.occupation ?? null,
          personalNotes: input.personalNotes ?? null,
          consentGiven: input.consentGiven,
          consentTimestamp: input.consentGiven ? new Date() : null,
          createdById: actor.id,
        },
      });
      tenantId = tenant.id;

      const today = todayIST();
      const targetStatus = input.isDraft
        ? "DRAFT"
        : input.joiningDate > today
          ? "UPCOMING"
          : "ACTIVE";

      const tenancy = await tx.tenancy.create({
        data: {
          propertyId,
          tenantId,
          policyVersionId: latestPolicy.id,
          currentBedId: input.isDraft ? null : input.bedId ?? null,
          status: targetStatus,
          joiningDate: localDateToUtcDate(input.joiningDate),
          rentCycleAnchorDay: joiningParsed.day,
          monthlyRentPaise,
          requiredDepositPaise,
          minimumStayCompletionDate: localDateToUtcDate(minStayDate),
          billingCommencementDate: localDateToUtcDate(input.joiningDate),
          termsAcknowledgedAt: input.termsAcknowledged ? new Date() : null,
          termsAckMethod: input.termsAcknowledged
            ? input.termsAckMethod || "IN_APP_EXPLICIT_ACK"
            : null,
          onboardingStep: input.onboardingStep,
          createdById: actor.id,
        },
      });
      tenancyId = tenancy.id;
    }

    if (input.companyName || input.employeeId || input.designation) {
      await tx.tenantEmployment.upsert({
        where: { tenantId },
        update: {
          companyName: input.companyName ?? null,
          employeeId: input.employeeId ?? null,
          designation: input.designation ?? null,
          officeAddress: input.officeAddress ?? null,
        },
        create: {
          tenantId,
          companyName: input.companyName ?? null,
          employeeId: input.employeeId ?? null,
          designation: input.designation ?? null,
          officeAddress: input.officeAddress ?? null,
        },
      });
    }

    for (const contact of input.contacts) {
      await tx.tenantContact.create({
        data: {
          tenantId,
          contactType: contact.contactType,
          fullName: contact.fullName,
          relationship: contact.relationship,
          primaryPhone: contact.primaryPhone,
          secondaryPhone: contact.secondaryPhone || null,
          address: contact.address ?? null,
          isEmergencyContact: contact.isEmergencyContact,
        },
      });
    }

    const hasParent = input.contacts.some(
      (c) => c.contactType === "PARENT" || c.contactType === "GUARDIAN"
    );
    const hasRef = input.contacts.some((c) => c.contactType === "LOCAL_REFERENCE");

    await tx.onboardingChecklist.upsert({
      where: { tenancyId },
      update: {
        personalDetailsDone: true,
        parentContactCollected: hasParent,
        localReferenceCollected: hasRef,
        bedAllocated: !input.isDraft && Boolean(input.bedId),
        termsAcknowledged: input.termsAcknowledged,
      },
      create: {
        tenancyId,
        personalDetailsDone: true,
        parentContactCollected: hasParent,
        localReferenceCollected: hasRef,
        bedAllocated: !input.isDraft && Boolean(input.bedId),
        termsAcknowledged: input.termsAcknowledged,
      },
    });

    if (input.tenancyId && !input.isDraft) {
      const today = todayIST();
      const targetStatus = input.joiningDate > today ? "UPCOMING" : "ACTIVE";
      await tx.tenancy.update({
        where: { id: tenancyId },
        data: {
          status: targetStatus,
          currentBedId: input.bedId ?? null,
          joiningDate: localDateToUtcDate(input.joiningDate),
          rentCycleAnchorDay: joiningParsed.day,
          monthlyRentPaise,
          requiredDepositPaise,
          minimumStayCompletionDate: localDateToUtcDate(minStayDate),
          billingCommencementDate: localDateToUtcDate(input.joiningDate),
          termsAcknowledgedAt: input.termsAcknowledged ? new Date() : null,
          termsAckMethod: input.termsAcknowledged
            ? input.termsAckMethod || "IN_APP_EXPLICIT_ACK"
            : null,
          onboardingStep: 8,
        },
      });
    }

    if (!input.isDraft && targetBed) {
      const today = todayIST();
      const isUpcoming = input.joiningDate > today;

      if (!isUpcoming) {
        await tx.bedOccupancy.create({
          data: {
            tenancyId,
            bedId: targetBed.id,
            startDate: localDateToUtcDate(input.joiningDate),
            createdById: actor.id,
          },
        });
      }

      await tx.bed.update({
        where: { id: targetBed.id },
        data: { status: isUpcoming ? "RESERVED" : "OCCUPIED" },
      });
    }

    await recordAuditLog(tx, {
      propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: input.isDraft ? "TENANT_ONBOARDING_DRAFT_SAVED" : "TENANT_ONBOARDED",
      entityType: "Tenancy",
      entityId: tenancyId,
      newValues: {
        tenantId,
        fullLegalName: input.fullLegalName,
        bedId: input.bedId,
        joiningDate: input.joiningDate,
        isDraft: input.isDraft,
      },
    });

    if (input.idempotencyKey) {
      await tx.idempotencyRecord.create({
        data: {
          key: input.idempotencyKey,
          operation: "ONBOARD_TENANT",
          responseJson: { tenantId, tenancyId },
        },
      });
    }

    return { tenantId, tenancyId, isDraft: input.isDraft, duplicateDetected: false };
  });

  if (result.duplicateDetected || result.isDraft) {
    return result;
  }

  // Generate due rent charges up to today if active
  await runRentGenerationJob(prisma, {
    propertyId,
    triggeredBy: "MANUAL",
    actor,
  });

  const payDate = input.initialPaymentDate ?? input.joiningDate;
  if (input.initialDepositReceivedPaise > 0) {
    await recordPayment(prisma, actor, {
      tenancyId: result.tenancyId,
      paymentCategory: "SECURITY_DEPOSIT",
      amountPaise: input.initialDepositReceivedPaise,
      paymentDate: payDate,
      paymentMethod: input.initialPaymentMethod,
      transactionRef: input.initialPaymentRef ?? null,
      notes: "Initial security deposit at onboarding",
      idempotencyKey: input.idempotencyKey
        ? `${input.idempotencyKey}-deposit`
        : undefined,
    });
  }

  if (input.initialRentReceivedPaise > 0) {
    await recordPayment(prisma, actor, {
      tenancyId: result.tenancyId,
      paymentCategory: "RENT",
      amountPaise: input.initialRentReceivedPaise,
      paymentDate: payDate,
      paymentMethod: input.initialPaymentMethod,
      transactionRef: input.initialPaymentRef ?? null,
      notes: "Initial rent payment at onboarding",
      idempotencyKey: input.idempotencyKey
        ? `${input.idempotencyKey}-rent`
        : undefined,
    });
  }

  return result;
}

/**
 * Transfers an active tenant from their current bed to another vacant bed.
 * - Preserves original joiningDate, rentCycleAnchorDay, minimumStayCompletionDate.
 * - Never creates duplicate rent charges or resets the rental cycle.
 * - Preserves historical BedOccupancy record with endDate = transferDate.
 */
export async function transferTenantBed(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    targetBedId: string;
    transferDate: LocalDateString;
    reason: string;
  }
) {
  assertPermission(actor, PERMISSIONS.TRANSFER_BED);

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
      include: { currentBed: true },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (tenancy.status !== "ACTIVE" && tenancy.status !== "NOTICE_SERVING") {
      throw new Error("Only active or notice-serving tenants can transfer beds");
    }
    if (tenancy.currentBedId === input.targetBedId) {
      throw new Error("Target bed is the same as the current bed");
    }

    const targetBed = await tx.bed.findUniqueOrThrow({
      where: { id: input.targetBedId },
    });
    if (targetBed.propertyId !== actor.propertyId) {
      throw new Error("Target bed does not belong to this property");
    }
    if (targetBed.status === "OCCUPIED" || targetBed.status === "UNDER_MAINTENANCE") {
      throw new Error(`Target bed ${targetBed.code} is not available (${targetBed.status})`);
    }
    const existingTargetOcc = await tx.bedOccupancy.findFirst({
      where: { bedId: targetBed.id, endDate: null },
    });
    if (existingTargetOcc) {
      throw new Error(`Target bed ${targetBed.code} already has an active occupancy`);
    }

    const currentOcc = await tx.bedOccupancy.findFirst({
      where: { tenancyId: tenancy.id, endDate: null },
    });

    const previousBedCode = tenancy.currentBed?.code ?? null;

    if (currentOcc) {
      await tx.bedOccupancy.update({
        where: { id: currentOcc.id },
        data: {
          endDate: localDateToUtcDate(input.transferDate),
          transferReason: input.reason,
        },
      });
    }

    if (tenancy.currentBedId) {
      await tx.bed.update({
        where: { id: tenancy.currentBedId },
        data: { status: "VACANT" },
      });
    }

    await tx.bedOccupancy.create({
      data: {
        tenancyId: tenancy.id,
        bedId: targetBed.id,
        startDate: localDateToUtcDate(input.transferDate),
        transferReason: input.reason,
        createdById: actor.id,
      },
    });

    const updatedTenancy = await tx.tenancy.update({
      where: { id: tenancy.id },
      data: { currentBedId: targetBed.id },
    });

    await tx.bed.update({
      where: { id: targetBed.id },
      data: { status: "OCCUPIED" },
    });

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "BED_TRANSFERRED",
      entityType: "Tenancy",
      entityId: tenancy.id,
      previousValues: { bedCode: previousBedCode },
      newValues: { bedCode: targetBed.code, transferDate: input.transferDate },
      reason: input.reason,
    });

    return updatedTenancy;
  });
}

/**
 * Migrates an existing tenant with historical opening balances.
 * - Preserves originalJoiningDate for rent cycle anchor day & 6-month lock-in.
 * - Uses billingCommencementDate + lastPaidCycleEndDate so old years are NOT retroactively billed.
 * - Prevents duplicate opening balance entry via unique tenancyId constraint.
 */
export async function migrateOpeningBalanceTenant(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    fullLegalName: string;
    mobileNumber: string;
    permanentAddress: string;
    bedId: string;
    originalJoiningDate: LocalDateString;
    billingCommencementDate: LocalDateString;
    lastPaidCycleEndDate?: LocalDateString | null;
    depositHeldPaise: number;
    previousRentArrearsPaise: number;
    previousElectricityArrearsPaise: number;
    otherChargesPaise: number;
    advanceCreditPaise: number;
    notes?: string | null;
  }
) {
  assertPermission(actor, PERMISSIONS.CREATE_TENANT);
  assertPermission(actor, PERMISSIONS.ALLOCATE_BED);

  const result = await prisma.$transaction(async (tx) => {
    const propertyId = actor.propertyId;
    const latestPolicy = await tx.rentalPolicyVersion.findFirst({
      where: { propertyId },
      orderBy: { versionNumber: "desc" },
    });
    if (!latestPolicy) throw new Error("No policy version configured");

    const bed = await tx.bed.findUniqueOrThrow({ where: { id: input.bedId } });
    if (bed.propertyId !== propertyId) throw new Error("Cross-property access forbidden");
    if (bed.status === "OCCUPIED" || bed.status === "UNDER_MAINTENANCE") {
      throw new Error(`Bed ${bed.code} is not available`);
    }

    const activeOcc = await tx.bedOccupancy.findFirst({
      where: { bedId: bed.id, endDate: null },
    });
    if (activeOcc) {
      throw new Error(`Bed ${bed.code} already has an active occupancy`);
    }

    const tenantCode = await generateTenantCode(tx);
    const tenant = await tx.tenant.create({
      data: {
        propertyId,
        tenantCode,
        fullLegalName: input.fullLegalName,
        mobileNumber: input.mobileNumber,
        permanentAddress: input.permanentAddress,
        consentGiven: true,
        consentTimestamp: new Date(),
        createdById: actor.id,
      },
    });

    const joinParsed = parseLocalDate(input.originalJoiningDate);
    const minStayDate = getMinimumStayCompletionDate(
      input.originalJoiningDate,
      latestPolicy.minimumStayMonths
    );

    const tenancy = await tx.tenancy.create({
      data: {
        propertyId,
        tenantId: tenant.id,
        policyVersionId: latestPolicy.id,
        currentBedId: bed.id,
        status: "ACTIVE",
        joiningDate: localDateToUtcDate(input.originalJoiningDate),
        rentCycleAnchorDay: joinParsed.day,
        monthlyRentPaise: latestPolicy.monthlyRentPaise,
        requiredDepositPaise: latestPolicy.securityDepositPaise,
        minimumStayCompletionDate: localDateToUtcDate(minStayDate),
        billingCommencementDate: localDateToUtcDate(input.billingCommencementDate),
        isMigratedOpeningBalance: true,
        lastPaidCycleEndDate: input.lastPaidCycleEndDate
          ? localDateToUtcDate(input.lastPaidCycleEndDate)
          : null,
        onboardingStep: 8,
        createdById: actor.id,
      },
    });

    await tx.bedOccupancy.create({
      data: {
        tenancyId: tenancy.id,
        bedId: bed.id,
        startDate: localDateToUtcDate(input.originalJoiningDate),
        createdById: actor.id,
      },
    });

    await tx.bed.update({
      where: { id: bed.id },
      data: { status: "OCCUPIED" },
    });

    await tx.openingBalance.create({
      data: {
        tenancyId: tenancy.id,
        originalJoiningDate: localDateToUtcDate(input.originalJoiningDate),
        billingCommencementDate: localDateToUtcDate(input.billingCommencementDate),
        lastPaidCycleEndDate: input.lastPaidCycleEndDate
          ? localDateToUtcDate(input.lastPaidCycleEndDate)
          : null,
        depositHeldPaise: input.depositHeldPaise,
        previousRentArrearsPaise: input.previousRentArrearsPaise,
        previousElectricityArrearsPaise: input.previousElectricityArrearsPaise,
        otherChargesPaise: input.otherChargesPaise,
        advanceCreditPaise: input.advanceCreditPaise,
        notes: input.notes ?? null,
        createdById: actor.id,
      },
    });

    if (input.depositHeldPaise > 0) {
      await tx.depositTransaction.create({
        data: {
          propertyId,
          tenancyId: tenancy.id,
          txnType: "OPENING_BALANCE",
          amountPaise: input.depositHeldPaise,
          txnDate: localDateToUtcDate(input.billingCommencementDate),
          reason: "Opening security deposit held at migration",
          recordedById: actor.id,
        },
      });
    }

    if (input.previousRentArrearsPaise > 0) {
      await tx.billingCharge.create({
        data: {
          propertyId,
          tenancyId: tenancy.id,
          chargeType: "OPENING_RENT_ARREAR",
          dueDate: localDateToUtcDate(input.billingCommencementDate),
          originalAmountPaise: input.previousRentArrearsPaise,
          adjustedAmountPaise: input.previousRentArrearsPaise,
          status: "OVERDUE",
          description: "Opening rent arrears at migration",
          createdById: actor.id,
        },
      });
    }

    if (input.previousElectricityArrearsPaise > 0) {
      await tx.billingCharge.create({
        data: {
          propertyId,
          tenancyId: tenancy.id,
          chargeType: "OPENING_ELECTRICITY_ARREAR",
          dueDate: localDateToUtcDate(input.billingCommencementDate),
          originalAmountPaise: input.previousElectricityArrearsPaise,
          adjustedAmountPaise: input.previousElectricityArrearsPaise,
          status: "OVERDUE",
          description: "Opening electricity arrears at migration",
          createdById: actor.id,
        },
      });
    }

    if (input.otherChargesPaise > 0) {
      await tx.billingCharge.create({
        data: {
          propertyId,
          tenancyId: tenancy.id,
          chargeType: "OTHER",
          dueDate: localDateToUtcDate(input.billingCommencementDate),
          originalAmountPaise: input.otherChargesPaise,
          adjustedAmountPaise: input.otherChargesPaise,
          status: "OVERDUE",
          description: "Opening other charges at migration",
          createdById: actor.id,
        },
      });
    }

    if (input.advanceCreditPaise > 0) {
      await tx.creditLedgerEntry.create({
        data: {
          tenancyId: tenancy.id,
          entryType: "OPENING_ADVANCE",
          amountPaise: input.advanceCreditPaise,
          notes: "Opening advance credit at migration",
          createdById: actor.id,
        },
      });
    }

    await tx.onboardingChecklist.create({
      data: {
        tenancyId: tenancy.id,
        personalDetailsDone: true,
        bedAllocated: true,
        depositRecorded: input.depositHeldPaise > 0,
      },
    });

    await recordAuditLog(tx, {
      propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "OPENING_BALANCE_MIGRATED",
      entityType: "Tenancy",
      entityId: tenancy.id,
      newValues: {
        fullLegalName: input.fullLegalName,
        bedCode: bed.code,
        originalJoiningDate: input.originalJoiningDate,
        billingCommencementDate: input.billingCommencementDate,
        depositHeldPaise: input.depositHeldPaise,
        previousRentArrearsPaise: input.previousRentArrearsPaise,
      },
    });

    return { tenantId: tenant.id, tenancyId: tenancy.id };
  });

  await runRentGenerationJob(prisma, {
    propertyId: actor.propertyId,
    triggeredBy: "MANUAL",
    actor,
  });

  return result;
}
