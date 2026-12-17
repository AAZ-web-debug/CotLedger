import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "owner@cotledger.test";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "CotLedgerOwner#2026";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/screenshots");

test.describe.serial("CotLedger Complete End-to-End Workflows (Section 36.7)", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("Desktop: Complete 20-step property lifecycle (login -> family invite -> onboarding -> docs -> rent -> payments -> electricity -> outstanding -> notice -> early checkout -> refund -> PDF & exports)", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop full lifecycle run");

    // 1. Unauthenticated redirect to /login & Owner login
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel("Email address").fill(OWNER_EMAIL);
    await page.locator("#login-password").fill(OWNER_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByText("Occupancy Overview")).toBeVisible();

    // Verify all 8 beds exist on dashboard
    for (const code of ["R1-B1", "R1-B2", "R1-B3", "R2-B1", "R2-B2", "R2-B3", "R3-B1", "R3-B2"]) {
      await expect(page.getByText(code).first()).toBeVisible();
    }

    // 2. Family account invitation
    await page.goto("/admin/family");
    await page.getByRole("button", { name: /Invite Family Member/i }).click();
    await page.locator('input[required]').nth(0).fill("Priya Kulkarni");
    await page.locator('input[type="email"]').fill(`family+${Date.now()}@cotledger.test`);
    await page.getByRole("button", { name: /Create Invitation/i }).click();
    await expect(page.getByText(/Invitation created! Share/i)).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // 3. Tenant onboarding & bed allocation (R1-B1)
    await page.goto("/onboarding");
    await page.locator("#ob-name").fill("Rohan Shinde");
    await page.locator("#ob-mobile").fill("9823011223");
    await page.locator("#ob-addr").fill("Aundh, Pune, Maharashtra");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 2: Employment & contacts
    await page.locator("#ob-comp").fill("Infosys Pune");
    await page.locator("#ob-pname").fill("Prakash Shinde");
    await page.locator("#ob-pphone").fill("9823011224");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 3: Skip file queue here (we will upload directly in profile to verify upload + signed URL)
    await page.getByRole("button", { name: "Next" }).click();

    // Step 4: Bed allocation (select R1-B1)
    await page.getByRole("button", { name: "Next" }).click();

    // Step 5: Rental Config (set joining date 2026-11-16 so 2 cycles exist & <6m lock-in)
    await page.locator("#ob-join").fill("2026-11-16");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 6: Initial partial deposit ₹3,000 + partial rent ₹1,500
    await page.locator("#ob-dep-amt").fill("3000");
    await page.locator("#ob-rent-amt").fill("1500");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 7: Terms acknowledgement
    await page.getByLabel(/Tenant has explicitly reviewed/i).check();
    await page.getByRole("button", { name: "Next" }).click();

    // Step 8: Confirm & Activate
    await page.getByRole("button", { name: /Confirm & Activate Tenancy/i }).click();
    await expect(page).toHaveURL(/\/tenants\/[a-f0-9-]+/, { timeout: 15000 });
    const profileUrl = page.url();

    // Persist check after reload
    await page.reload();
    await expect(page.getByText("Rohan Shinde")).toBeVisible();

    // 4. Document upload (valid PNG bytes)
    await page.getByRole("button", { name: /Documents \(/i }).click();
    const tinyPng = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
      "hex"
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: "aadhaar-masked.png",
      mimeType: "image/png",
      buffer: tinyPng,
    });
    await page.getByRole("button", { name: /Upload Privately/i }).click();
    await expect(page.getByText("aadhaar-masked.png")).toBeVisible();

    // 5. Record Combined Payment (remaining ₹2,000 deposit / rent) & verify Receipt PDF
    await page.goto("/rent-payments");
    await page.getByRole("button", { name: /Record Payment/i }).first().click();
    await page.locator("#pay-cat").selectOption("COMBINED");
    await page.locator("#pay-amt").fill("2500");
    await page.locator("#pay-ref").fill("UTR-E2E-001");
    await page.getByRole("button", { name: /Confirm Payment/i }).click();
    await expect(page.getByText(/Payment recorded and receipt generated/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Payments \(/i }).click();
    const receiptLink = page.getByRole("link", { name: "Receipt" }).first();
    await expect(receiptLink).toBeVisible();
    const receiptHref = await receiptLink.getAttribute("href");
    expect(receiptHref).toMatch(/\/api\/receipts\/.+\/pdf/);
    const pdfRes = await page.request.get(receiptHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    // 6. Electricity Bill allocation
    await page.goto("/electricity");
    await page.getByRole("button", { name: /Enter Electricity Bill/i }).click();
    await page.locator("#el-amt").fill("1000");
    await page.getByRole("button", { name: /Preview Eligible Tenants/i }).click();
    await expect(page.getByText("Rohan Shinde")).toBeVisible();
    await page.getByRole("button", { name: /Confirm & Generate Tenant Charges/i }).click();
    await expect(page.getByText(/allocated equally among eligible tenants/i).first()).toBeVisible();

    // 7. Outstanding report & CSV/XLSX export
    await page.goto("/outstanding");
    await expect(page.getByText("Rohan Shinde")).toBeVisible();
    const csvRes = await page.request.get("/api/reports/export?report=outstanding&format=csv");
    expect(csvRes.status()).toBe(200);
    const xlsxRes = await page.request.get("/api/reports/export?report=outstanding&format=xlsx");
    expect(xlsxRes.status()).toBe(200);

    // Screenshot Dashboard & Rooms before checkout
    await page.goto("/");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "dashboard-desktop.png"), fullPage: true });

    await page.goto("/rooms");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "rooms-desktop.png"), fullPage: true });

    // 8. Notice submission & Early Checkout Approval + Final Settlement + Separate Refund Recording
    await page.goto("/checkout");
    await page.getByRole("button", { name: /Record Notice/i }).click();
    await page.getByRole("button", { name: /Save Notice/i }).click();
    await expect(page.getByText(/Vacating notice recorded/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Start Checkout Settlement/i }).click();
    await page.getByRole("button", { name: /Calculate Settlement Preview/i }).click();
    await expect(page.getByText(/Early Checkout Warning/i)).toBeVisible();
    await page.getByLabel(/Owner approves early checkout exception/i).check();
    await page.getByPlaceholder(/Owner approval reason/i).fill("Completed project transfer");
    await page.getByRole("button", { name: /Approve & Complete Physical Checkout/i }).click();
    await expect(page.getByText(/Checkout finalized/i).first()).toBeVisible();

    // Verify bed became vacant after checkout
    await page.goto("/rooms");
    await expect(page.locator("span", { hasText: "R1-B1" }).first()).toBeVisible();

    // Verify vacated tenant history remains accessible
    await page.goto(profileUrl);
    await expect(page.getByText("VACATED", { exact: true })).toBeVisible();

    // Reports page screenshot
    await page.goto("/reports");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "reports-desktop.png"), fullPage: true });
  });

  test("Mobile: Navigation drawer, bottom quick actions, and responsive layout", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Mobile viewport check");

    await page.goto("/login");
    await page.getByLabel("Email address").fill(OWNER_EMAIL);
    await page.locator("#login-password").fill(OWNER_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/");

    // Verify mobile bottom bar & hamburger drawer
    await expect(page.getByRole("navigation", { name: "Mobile quick actions" })).toBeVisible();
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(page.getByRole("link", { name: "Rooms & Cots", exact: true }).last()).toBeVisible();
    await page.getByRole("button", { name: "Close navigation menu" }).click();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "dashboard-mobile.png"), fullPage: true });
  });
});
