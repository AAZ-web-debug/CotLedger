import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const DEFAULT_TERMS_TEXT = `1. Security deposit or advance amount is ₹5,000 per cot.
2. Monthly rent is ₹2,000 per cot plus actual electricity charges divided equally among overlapping active/eligible tenants.
3. Minimum stay lock-in period is 6 calendar months from the original joining date.
4. One calendar month's advance notice is required before vacating.
5. A tolerance of 7 calendar days is permitted for a shortfall in the required 1-month notice period.
6. Serious complaints from roommates or society members may result in formal warnings or an owner-reviewed urgent termination workflow, subject to applicable law.
7. A one-time checkout cleaning charge of ₹250 applies at checkout.
8. Rent is payable according to each tenant's individual joining-date-based rental cycle.
9. Valid notice (or notice within the 7-day tolerance) permits prorated rent for the final partial rental cycle.
10. Insufficient or absent notice results in the full ₹2,000 rent charge for the applicable final rental cycle instead of prorated rent.
11. Early checkout before completing 6 calendar months requires explicit owner approval.
12. The owner may approve individual exceptions and modify applicable deductions with an audit record.`;

async function seedProduction() {
  const connectionString =
    process.env.DIRECT_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5432/cotledger?sslmode=disable";

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    let property = await prisma.property.findFirst({
      where: { city: "Talegaon Dabhade" },
    });

    if (!property) {
      property = await prisma.property.create({
        data: {
          appName: process.env.NEXT_PUBLIC_APP_NAME || "CotLedger",
          tagline: "Every cot. Every tenant. Every payment.",
          name: "Talegaon 2 BHK Cot Accommodation",
          address: "Talegaon Dabhade, Pune",
          city: "Talegaon Dabhade",
          district: "Pune",
          state: "Maharashtra",
          pinCode: "410506",
          propertyType: "2 BHK Residential Apartment",
          accommodationType: "Male Bachelor Accommodation (Cot Basis)",
          listingReference:
            "https://www.nobroker.in/property/2-bhk-apartment-for-rent-in-talegaon-dabhade-pune-for-rs-2000/8a9fb6827ff02baf017ff05b2c411091/detail",
          ownerName: "Property Owner",
          ownerPhone: "",
          currency: "INR",
          timezone: "Asia/Kolkata",
          dateFormat: "DD MMM YYYY",
        },
      });
      console.log("[seed] Created Property:", property.name);
    }

    const existingPolicy = await prisma.rentalPolicyVersion.findFirst({
      where: { propertyId: property.id, versionNumber: 1 },
    });

    if (!existingPolicy) {
      await prisma.rentalPolicyVersion.create({
        data: {
          propertyId: property.id,
          versionNumber: 1,
          effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
          monthlyRentPaise: 200000, // ₹2,000
          securityDepositPaise: 500000, // ₹5,000
          cleaningChargePaise: 25000, // ₹250
          minimumStayMonths: 6,
          noticePeriodMonths: 1,
          noticeToleranceDays: 7,
          rentReminderLeadDays: 5,
          electricitySplitPolicy: "EQUAL_OVERLAP",
          monthEndAnchorPolicy: "RESTORE_ANCHOR",
          paymentAllocationPolicy: "OLDEST_FIRST",
          mandatoryDocuments: ["PHOTOGRAPH", "MASKED_AADHAAR", "COMPANY_ID"],
          allowedMimeTypes: [
            "application/pdf",
            "image/jpeg",
            "image/png",
            "image/webp",
          ],
          maxUploadBytes: 5 * 1024 * 1024,
          documentRetentionDays: 365,
          termsText: DEFAULT_TERMS_TEXT,
          notes: "Initial seeded property financial policy",
        },
      });
      console.log("[seed] Created RentalPolicyVersion v1");
    }

    const roomConfigs = [
      { code: "R1", name: "Room 1", capacity: 3, sortOrder: 1, beds: ["R1-B1", "R1-B2", "R1-B3"] },
      { code: "R2", name: "Room 2", capacity: 3, sortOrder: 2, beds: ["R2-B1", "R2-B2", "R2-B3"] },
      { code: "R3", name: "Room 3", capacity: 2, sortOrder: 3, beds: ["R3-B1", "R3-B2"] },
    ];

    for (const rc of roomConfigs) {
      let room = await prisma.room.findUnique({
        where: { propertyId_code: { propertyId: property.id, code: rc.code } },
      });
      if (!room) {
        room = await prisma.room.create({
          data: {
            propertyId: property.id,
            code: rc.code,
            name: rc.name,
            capacity: rc.capacity,
            sortOrder: rc.sortOrder,
          },
        });
      }

      for (let i = 0; i < rc.beds.length; i++) {
        const bedCode = rc.beds[i]!;
        const existingBed = await prisma.bed.findUnique({ where: { code: bedCode } });
        if (!existingBed) {
          await prisma.bed.create({
            data: {
              propertyId: property.id,
              roomId: room.id,
              code: bedCode,
              label: `Bed ${i + 1}`,
              status: "VACANT",
              sortOrder: i + 1,
            },
          });
        }
      }
    }

    console.log("[seed] Verified 3 rooms and 8 beds (R1-B1..R3-B2). No fake tenants or payments seeded.");
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

seedProduction().catch((err) => {
  console.error("[seed] Error:", err);
  process.exit(1);
});
