export const ACCEPTED_DOCUMENT_EXTENSIONS = ".pdf,.jpg,.jpeg,.png,.webp";
export const ACCEPTED_IMAGE_EXTENSIONS = ".jpg,.jpeg,.png,.webp";
export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type ClientDetectedMime =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export interface LocalFileValidationResult {
  valid: boolean;
  detectedMime?: ClientDetectedMime;
  error?: string;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function shortMimeLabel(mime: string | undefined): string {
  switch (mime) {
    case "application/pdf":
      return "PDF";
    case "image/jpeg":
      return "JPEG";
    case "image/png":
      return "PNG";
    case "image/webp":
      return "WebP";
    default:
      return "File";
  }
}

export async function validateLocalDocumentFile(
  file: File,
  options?: { maxBytes?: number; imagesOnly?: boolean }
): Promise<LocalFileValidationResult> {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  if (file.size === 0) {
    return {
      valid: false,
      error: "Selected file is empty (0 bytes). Choose a valid document.",
    };
  }
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `File size (${formatFileSize(file.size)}) exceeds the ${formatFileSize(maxBytes)} limit.`,
    };
  }

  try {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    let detected: ClientDetectedMime | undefined;

    // %PDF-
    if (
      header.length >= 4 &&
      header[0] === 0x25 &&
      header[1] === 0x50 &&
      header[2] === 0x44 &&
      header[3] === 0x46
    ) {
      detected = "application/pdf";
    }
    // JPEG: FF D8 FF
    else if (
      header.length >= 3 &&
      header[0] === 0xff &&
      header[1] === 0xd8 &&
      header[2] === 0xff
    ) {
      detected = "image/jpeg";
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    else if (
      header.length >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47
    ) {
      detected = "image/png";
    }
    // WebP: RIFF....WEBP
    else if (
      header.length >= 12 &&
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50
    ) {
      detected = "image/webp";
    }

    if (!detected) {
      return {
        valid: false,
        error: "Unsupported or corrupted file format. Allowed: PDF, JPEG, PNG, or WebP.",
      };
    }

    if (options?.imagesOnly && detected === "application/pdf") {
      return {
        valid: false,
        error: "Please upload an image (JPEG, PNG, or WebP) for a photograph.",
      };
    }

    return { valid: true, detectedMime: detected };
  } catch {
    return {
      valid: false,
      error: "Could not read file contents from device. Please select the file again.",
    };
  }
}
