import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "owner@cotledger.test";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "CotLedgerOwner#2026";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/screenshots-v2");

function buildTwoPagePdfBuffer(): Buffer {
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> >>\nendobj\n",
    "4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 7 0 R /Resources << /Font << /F1 6 0 R >> >> >>\nendobj\n",
    "5 0 obj\n<< /Length 44 >>\nstream\nBT /F1 14 Tf 24 120 Td (CotLedger Page 1) Tj ET\nendstream\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "7 0 obj\n<< /Length 44 >>\nstream\nBT /F1 14 Tf 24 120 Td (CotLedger Page 2) Tj ET\nendstream\nendobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "ascii"));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, "ascii");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}

const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

async function setColorScheme(page: Page, scheme: "light" | "dark") {
  await page.evaluate((mode) => {
    localStorage.setItem("cotledger-color-scheme", mode);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", mode);
  }, scheme);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, `Horizontal overflow on ${label}`).toBeLessThanOrEqual(2);
}

async function capture(page: Page, filename: string) {
  const out = path.join(SCREENSHOT_DIR, filename);
  try {
    await page.screenshot({ path: out, fullPage: true, animations: "disabled" });
  } catch {
    await page.screenshot({ path: out, fullPage: false, animations: "disabled" });
  }
}

test.describe.serial("CotLedger 2.0 End-to-End, Document Uploader, Lifecycle & Feedback QA", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("Desktop (1440px): Inline validation, Document Preview/Upload, Draft Delete, Edit, Blocked Delete, Archive/Restore & Lifecycle", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop full lifecycle run");
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Unauthenticated redirect to /login & verify custom inline validation (zero browser HTML bubbles)
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await setColorScheme(page, "light");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.getByText("Enter a valid account email address.")).toBeVisible();
    await expect(page.getByText("Enter your account password.")).toBeVisible();
    await capture(page, "20-inline-validation-login.png");

    await capture(page, "01-login-light-desktop.png");
    await setColorScheme(page, "dark");
    await page.waitForTimeout(150);
    await capture(page, "02-login-dark-desktop.png");

    // Sign in (Light theme for lifecycle)
    await setColorScheme(page, "light");
    await page.getByLabel("Email address").fill(OWNER_EMAIL);
    await page.locator("#login-password").fill(OWNER_PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByText(/8-Cot Schematic Overview/i)).toBeVisible();

    // Verify all 8 beds exist on dashboard
    for (const code of ["R1-B1", "R1-B2", "R1-B3", "R2-B1", "R2-B2", "R2-B3", "R3-B1", "R3-B2"]) {
      await expect(page.getByText(code).first()).toBeVisible();
    }

    await page.waitForTimeout(200);
    await capture(page, "03-dashboard-empty-light-desktop.png");
    await setColorScheme(page, "dark");
    await page.waitForTimeout(150);
    await capture(page, "04-dashboard-empty-dark-desktop.png");
    await setColorScheme(page, "light");

    // Verify Command Palette (Ctrl+K) navigation
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder(/Type a tenant name, bed/i)).toBeVisible();
    await page.getByPlaceholder(/Type a tenant name, bed/i).fill("Rooms");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/rooms/);

    // Verify Rooms Cot SideDrawer opens
    await page.getByRole("button", { name: /R1-B1/i }).first().click();
    await expect(page.getByRole("link", { name: /Allocate Cot/i })).toBeVisible();
    await page.getByRole("button", { name: "Close drawer" }).click();

    // 2. Family account invitation (custom validation + creation)
    await page.goto("/admin/family");
    await page.getByRole("button", { name: /Invite Family Member/i }).click();
    await page.getByRole("button", { name: /Create Invitation/i }).click();
    await expect(page.getByText("Enter the family member's full name.")).toBeVisible();
    const modal = page.locator("dialog[open]");
    await modal.locator("input").nth(0).fill("Priya Kulkarni");
    await modal.locator('input[type="email"]').fill(`family+${Date.now()}@cotledger.test`);
    await page.getByRole("button", { name: /Create Invitation/i }).click();
    await expect(page.getByText(/Invitation created! Share/i)).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // 3. Premium Document Upload & Preview + Draft Tenant Deletion
    await page.goto("/onboarding");
    await page.locator("#ob-name").fill("Draft Test Tenant");
    await page.locator("#ob-mobile").fill("9823099001");
    await page.locator("#ob-addr").fill("Kothrud, Pune");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel(/Tenant has explicitly reviewed/i).check();
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 5: Empty upload zones screenshot
    await expect(page.getByText(/5\. Documents & Verification/i)).toBeVisible();
    await page.waitForTimeout(150);
    await capture(page, "21-onboarding-docs-empty-light.png");

    // Reject spoofed file via magic-byte validation
    const idZoneInput = page.locator('input[type="file"][accept*=".pdf"]').nth(0);
    await idZoneInput.setInputFiles({
      name: "fake.png",
      mimeType: "image/png",
      buffer: Buffer.from("not actually a png"),
    });
    await expect(page.getByText(/Unsupported or corrupted file format/i)).toBeVisible();
    // Remove invalid file before adding valid files
    await page.locator('button[aria-label*="Remove fake.png"]').click();

    // Select valid photo + valid 2-page PDF
    const photoZoneInput = page.locator('input[type="file"][accept*=".jpg"]').first();
    await photoZoneInput.setInputFiles({
      name: "portrait.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    const pdfBuf = buildTwoPagePdfBuffer();
    await idZoneInput.setInputFiles({
      name: "aadhaar-2page.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });

    await expect(page.getByText("portrait.png")).toBeVisible();
    await expect(page.getByText("aadhaar-2page.pdf")).toBeVisible();
    await page.waitForTimeout(400);
    await capture(page, "22-onboarding-docs-previews.png");

    // Open full-screen PDF DocumentViewerModal and flip from Page 1 to Page 2
    await page.locator('button[aria-label*="Preview aadhaar-2page.pdf"]').click();
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
    await page.waitForTimeout(300);
    await capture(page, "23-doc-viewer-pdf-modal.png");
    await page.getByRole("button", { name: "Next PDF page" }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await page.keyboard.press("Escape");

    // Save Draft -> delete via Three-Dot menu with DELETE phrase check
    await page.getByRole("button", { name: /Save Draft/i }).click();
    await expect(page).toHaveURL(/\/tenants\/[a-f0-9-]+/, { timeout: 15000 });

    await page.goto("/tenants");
    await page.getByRole("tab", { name: /Upcoming \/ Drafts/i }).click();
    await expect(page.getByText("Draft Test Tenant").first()).toBeVisible();

    await page.getByRole("button", { name: /More actions for Draft Test Tenant/i }).first().click();
    await expect(page.getByRole("menuitem", { name: /Delete Draft/i })).toBeVisible();
    await capture(page, "24-tenant-actions-menu.png");
    await page.getByRole("menuitem", { name: /Delete Draft/i }).click();

    await expect(page.getByText("Delete Draft Onboarding Record")).toBeVisible();
    const confirmDeleteBtn = page.getByRole("button", { name: "Delete Tenant" });
    await expect(confirmDeleteBtn).toBeDisabled();
    await capture(page, "25-delete-draft-confirm.png");
    await page.getByPlaceholder("DELETE").fill("DELETE");
    await expect(confirmDeleteBtn).toBeEnabled();
    await confirmDeleteBtn.click();
    await expect(page.getByText(/Tenant permanently deleted/i).first()).toBeVisible();
    await expect(page.getByText("Draft Test Tenant")).toHaveCount(0);

    // 4. Full Active Tenant Onboarding (Rohan Shinde on R1-B1)
    await page.goto("/onboarding");
    await page.locator("#ob-name").fill("Rohan Shinde");
    await page.locator("#ob-mobile").fill("9823011223");
    await page.locator("#ob-addr").fill("Aundh, Pune, Maharashtra");
    await page.getByRole("button", { name: "Next", exact: true }).click();

    await page.locator("#ob-comp").fill("Infosys Pune");
    await page.locator("#ob-pname").fill("Prakash Shinde");
    await page.locator("#ob-pphone").fill("9823011224");
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 3: Cot Allocation (R1-B1 is still vacant!)
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 4: Terms & Schedule
    await page.locator("#ob-join").fill("2026-11-16");
    await page.getByLabel(/Tenant has explicitly reviewed/i).check();
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 5: Skip upload here so we also verify Profile Document Vault upload
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 6: Initial payment
    await page.locator("#ob-dep-amt").fill("3000");
    await page.locator("#ob-rent-amt").fill("1500");
    await page.getByRole("button", { name: "Next", exact: true }).click();

    // Step 7: Review & Confirm
    await page.getByRole("button", { name: /Confirm & Activate Tenancy/i }).click();
    await expect(page).toHaveURL(/\/tenants\/[a-f0-9-]+/, { timeout: 15000 });
    const profileUrl = page.url();

    await page.reload();
    await expect(page.getByText("Rohan Shinde").first()).toBeVisible();

    // Verify Permanent Deletion is BLOCKED on Rohan Shinde (financial & occupancy history exists)
    await page.getByRole("button", { name: /More actions for Rohan Shinde/i }).click();
    await page.getByRole("menuitem", { name: /Delete Accidental Entry/i }).click();
    await expect(page.getByText("Permanent Deletion Blocked")).toBeVisible();
    await expect(page.getByText(/Blocking dependencies detected/i)).toBeVisible();
    await capture(page, "26-delete-blocked-financial.png");
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // Edit Tenant Details via EditTenantDialog
    await page.getByRole("button", { name: /Edit Tenant/i }).click();
    await expect(page.getByText("Edit Tenant Profile")).toBeVisible();
    const editModal = page.locator("dialog[open]");
    await editModal.locator('input').nth(9).fill("TCS Hinjewadi Phase 3");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText(/Tenant details updated/i).first()).toBeVisible();

    // Document Upload on Profile + Signed URL Preview inside DocumentViewerModal
    await page.getByRole("tab", { name: /Documents/i }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "aadhaar-masked.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByRole("button", { name: /Upload Selected Files/i }).click();
    await expect(page.getByText("aadhaar-masked.png").first()).toBeVisible();

    // 5. Record Combined Payment & verify Receipt PDF
    await page.goto("/rent-payments");
    await page.getByRole("button", { name: /Record Payment/i }).first().click();
    await page.locator("#pay-cat").selectOption("COMBINED");
    await page.locator("#pay-amt").fill("2500");
    await page.locator("#pay-ref").fill("UTR-E2E-001");
    await page.getByRole("button", { name: /Confirm Payment/i }).click();
    await expect(page.getByText(/Payment recorded/i).first()).toBeVisible();

    await page.getByRole("tab", { name: /Payments/i }).click();
    const receiptLink = page.getByRole("link", { name: "Receipt" }).first();
    await expect(receiptLink).toBeVisible();
    const receiptHref = await receiptLink.getAttribute("href");
    expect(receiptHref).toMatch(/\/api\/receipts\/.+\/pdf/);
    const pdfRes = await page.request.get(receiptHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    await capture(page, "05-rent-payments-light-desktop.png");

    // 6. Electricity Bill allocation with ConfirmDialog + ReasonPromptDialog check
    await page.goto("/electricity");
    await page.getByRole("button", { name: /Enter Electricity Bill/i }).click();
    await page.locator("#el-amt").fill("1000");
    await page.getByRole("button", { name: /Preview Eligible Tenants/i }).click();
    await expect(page.getByText("Rohan Shinde")).toBeVisible();
    await page.getByRole("button", { name: /Confirm & Generate Tenant Charges/i }).click();
    await expect(page.getByText("Confirm Electricity Bill Allocation")).toBeVisible();
    await page.getByRole("button", { name: "Generate Tenant Charges", exact: true }).click();
    await expect(page.getByText(/Electricity charges generated/i).first()).toBeVisible();

    // Open Reversal ReasonPromptDialog (confirm custom modal replaces window.prompt) and cancel
    await page.getByRole("button", { name: "Reverse" }).first().click();
    await expect(page.getByText("Reverse Electricity Bill (Owner Only)")).toBeVisible();
    await capture(page, "27-electricity-reason-prompt.png");
    await page.getByRole("button", { name: "Cancel" }).click();

    // 7. Outstanding report & CSV/XLSX export
    await page.goto("/outstanding");
    await expect(page.getByText("Rohan Shinde").first()).toBeVisible();
    const csvRes = await page.request.get("/api/reports/export?report=outstanding&format=csv");
    expect(csvRes.status()).toBe(200);
    const xlsxRes = await page.request.get("/api/reports/export?report=outstanding&format=xlsx");
    expect(xlsxRes.status()).toBe(200);

    // Populated Dashboard & Rooms screenshots (Light + Dark)
    await page.goto("/");
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, "dashboard-populated-desktop");
    await capture(page, "06-dashboard-populated-light-desktop.png");
    await setColorScheme(page, "dark");
    await page.waitForTimeout(150);
    await capture(page, "07-dashboard-populated-dark-desktop.png");

    await page.goto("/rooms");
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "rooms-populated-dark-desktop");
    await capture(page, "08-rooms-populated-dark-desktop.png");
    await setColorScheme(page, "light");
    await page.waitForTimeout(150);
    await capture(page, "09-rooms-populated-light-desktop.png");

    // 8. Notice & Early Checkout Settlement + ConfirmDialog
    await page.goto("/checkout");
    await page.getByRole("button", { name: /Record Notice/i }).click();
    await page.getByRole("button", { name: /Save Notice/i }).click();
    await expect(page.getByText(/Vacating notice recorded/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Start Checkout Settlement/i }).click();
    await page.getByRole("button", { name: /Calculate Settlement Preview/i }).click();
    await expect(page.getByText(/Early Checkout Warning/i)).toBeVisible();
    await page.getByLabel(/Owner approves early checkout exception/i).check();
    await page
      .getByPlaceholder(/Owner approval reason/i)
      .fill("Completed project transfer");
    await page
      .getByRole("button", { name: /Approve & Complete Physical Checkout/i })
      .click();
    await expect(page.getByRole("button", { name: "Finalize Checkout" })).toBeVisible();
    await page.getByRole("button", { name: "Finalize Checkout", exact: true }).click();
    await expect(page.getByText(/Physical checkout completed/i).first()).toBeVisible();

    // Wait for REFUND_PENDING settlement card and record refund payout cleanly before archiving
    const recordRefundBtn = page.getByRole("button", { name: "Record Refund Paid" }).first();
    await recordRefundBtn.waitFor({ state: "visible", timeout: 8000 });
    await recordRefundBtn.click();
    await page.getByRole("button", { name: "Confirm Refund Paid" }).click();
    await page
      .locator("dialog[open]")
      .last()
      .getByRole("button", { name: "Record Refund Paid", exact: true })
      .click();
    await expect(page.getByText(/Refund payment recorded/i).first()).toBeVisible();

    await page.goto(profileUrl);
    await expect(page.getByText("VACATED", { exact: true }).first()).toBeVisible();

    // 9. Archive & Restore Vacated Record via TenantActionsMenu
    await page.goto("/tenants");
    await page.getByRole("tab", { name: "Vacated", exact: true }).click();
    await expect(page.getByText("Rohan Shinde").first()).toBeVisible();

    await page.getByRole("button", { name: /More actions for Rohan Shinde/i }).first().click();
    await page.getByRole("menuitem", { name: /Archive Record/i }).click();
    await expect(page.getByText("Archive Tenant Record")).toBeVisible();
    await capture(page, "28-archive-confirm.png");
    await page.getByRole("button", { name: "Archive Record", exact: true }).click();
    await expect(page.getByText(/Tenant record archived/i).first()).toBeVisible();

    // Verify present in Archived & restore cleanly without allocating a bed
    await page.getByRole("tab", { name: "Archived", exact: true }).click();
    await expect(page.getByText("Rohan Shinde").first()).toBeVisible();
    await page.getByRole("button", { name: /More actions for Rohan Shinde/i }).first().click();
    await page.getByRole("menuitem", { name: /Restore Archived Record/i }).click();
    await expect(page.getByText(/Does NOT allocate a cot/i)).toBeVisible();
    await page.getByRole("button", { name: "Restore Record", exact: true }).click();
    await expect(page.getByText(/Archived record restored/i).first()).toBeVisible();

    await page.goto("/reports");
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, "reports-desktop");
    await capture(page, "15-reports-light-desktop.png");
  });

  test("Mobile (360px / 390px): Navigation, Tenants cards & dark mode zero overflow", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Mobile viewport check");
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto("/login");
    await assertNoHorizontalOverflow(page, "login-mobile");
    await capture(page, "16-login-mobile.png");

    await page.getByLabel("Email address").fill(OWNER_EMAIL);
    await page.locator("#login-password").fill(OWNER_PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page).toHaveURL("/");

    await expect(
      page.getByRole("navigation", { name: "Mobile quick navigation" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "dashboard-mobile-390");

    await setColorScheme(page, "dark");
    await page.waitForTimeout(150);
    await capture(page, "17-dashboard-dark-mobile.png");

    await page.goto("/tenants");
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "tenants-mobile-dark");
    await capture(page, "29-tenants-mobile-dark.png");

    await setColorScheme(page, "light");
    await page.waitForTimeout(150);
    await page.goto("/");
    await capture(page, "18-dashboard-light-mobile.png");

    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(
      page.getByRole("link", { name: "Rooms & Cots", exact: true }).last()
    ).toBeVisible();
    await page.getByRole("button", { name: "Close navigation menu" }).click();

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/rooms");
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "rooms-mobile-360");
    await capture(page, "19-rooms-mobile-360.png");
  });
});
