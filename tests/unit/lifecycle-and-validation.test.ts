import { describe, expect, it } from "vitest";
import { validateLocalDocumentFile } from "@/lib/documents/client-validation";
import {
  classifyClientError,
  isValidIndianMobile,
  isValidOptionalEmail,
} from "@/lib/errors/client-errors";

describe("Document magic-byte validation", () => {
  it("accepts valid PDF, PNG, JPEG, and WebP headers", async () => {
    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])], "id.pdf", {
      type: "application/pdf",
    });
    const pngFile = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])],
      "photo.png",
      { type: "image/png" }
    );
    const jpegFile = new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])],
      "aadhaar.jpg",
      { type: "image/jpeg" }
    );
    const webpFile = new File(
      [new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])],
      "pic.webp",
      { type: "image/webp" }
    );

    expect((await validateLocalDocumentFile(pdfFile)).detectedMime).toBe("application/pdf");
    expect((await validateLocalDocumentFile(pngFile)).detectedMime).toBe("image/png");
    expect((await validateLocalDocumentFile(jpegFile)).detectedMime).toBe("image/jpeg");
    expect((await validateLocalDocumentFile(webpFile)).detectedMime).toBe("image/webp");
  });

  it("rejects spoofed extension, empty files, oversized files, and PDF when imagesOnly is set", async () => {
    const spoofedPng = new File(["not actually a png image"], "fake.png", {
      type: "image/png",
    });
    const resSpoof = await validateLocalDocumentFile(spoofedPng);
    expect(resSpoof.valid).toBe(false);
    expect(resSpoof.error).toMatch(/Unsupported or corrupted file format/i);

    const empty = new File([], "empty.pdf", { type: "application/pdf" });
    expect((await validateLocalDocumentFile(empty)).valid).toBe(false);

    const big = new File([new Uint8Array(1024 * 600)], "huge.jpg", {
      type: "image/jpeg",
    });
    const resBig = await validateLocalDocumentFile(big, { maxBytes: 1024 * 500 });
    expect(resBig.valid).toBe(false);
    expect(resBig.error).toMatch(/exceeds/i);

    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "doc.pdf", {
      type: "application/pdf",
    });
    const resImgOnly = await validateLocalDocumentFile(pdf, { imagesOnly: true });
    expect(resImgOnly.valid).toBe(false);
    expect(resImgOnly.error).toMatch(/photograph/i);
  });
});

describe("Global client error translation & input helpers", () => {
  it("translates 401/403/500 statuses cleanly without exposing Prisma/SQL internals", () => {
    const unauth = classifyClientError(401, "Unauthorized");
    expect(unauth.code).toBe("SESSION_EXPIRED");
    expect(unauth.title).toMatch(/Session expired/i);

    const forbid = classifyClientError(403, "Prisma query blocked");
    expect(forbid.code).toBe("FORBIDDEN");
    expect(forbid.message).not.toContain("Prisma");

    const sanitized = classifyClientError(
      400,
      "Invalid `prisma.tenant.delete()` invocation: Foreign key constraint"
    );
    expect(sanitized.message).not.toContain("prisma");
    expect(sanitized.message).not.toContain("Foreign key");
  });

  it("validates Indian mobile numbers and optional emails", () => {
    expect(isValidIndianMobile("9823011223")).toBe(true);
    expect(isValidIndianMobile("+91 9823011223")).toBe(true);
    expect(isValidIndianMobile("12345")).toBe(false);

    expect(isValidOptionalEmail("")).toBe(true);
    expect(isValidOptionalEmail("owner@cotledger.test")).toBe(true);
    expect(isValidOptionalEmail("bad-email")).toBe(false);
  });
});
