export interface ApiErrorInfo {
  status?: number;
  code?: string;
  title: string;
  message: string;
  fieldErrors?: Record<string, string>;
  retryable: boolean;
}

export function classifyClientError(
  status: number | undefined,
  rawMessage: string | undefined,
  fallbackMessage = "The operation could not be completed. Please verify your details and try again.",
  fieldErrors?: Record<string, string>
): ApiErrorInfo {
  if (
    (!status || status === 0) &&
    typeof navigator !== "undefined" &&
    navigator.onLine === false
  ) {
    return {
      status: 0,
      code: "OFFLINE",
      title: "No internet connection",
      message: "Check your connection and retry when back online. Your entered details have been preserved.",
      retryable: true,
    };
  }

  if (status === 401) {
    return {
      status: 401,
      code: "SESSION_EXPIRED",
      title: "Session expired",
      message: "Your session has expired for security. Please sign in again to continue.",
      retryable: false,
    };
  }

  if (status === 403) {
    return {
      status: 403,
      code: "FORBIDDEN",
      title: "Permission required",
      message:
        rawMessage && !rawMessage.includes("Prisma")
          ? rawMessage
          : "Only the property owner or an authorized family account can perform this action.",
      retryable: false,
    };
  }

  if (status === 404) {
    return {
      status: 404,
      code: "NOT_FOUND",
      title: "Record not found",
      message: rawMessage || "The requested record or document could not be found or was already removed.",
      retryable: false,
    };
  }

  if (status === 409) {
    return {
      status: 409,
      code: "CONFLICT",
      title: "Action blocked by existing record",
      message: rawMessage || "This conflicts with an existing occupancy, charge, or transaction.",
      retryable: false,
    };
  }

  if (status && status >= 500) {
    return {
      status,
      code: "SERVER_ERROR",
      title: "Service temporarily unavailable",
      message: "The server encountered a temporary error. Your entered form values have been preserved.",
      retryable: true,
    };
  }

  const sanitized =
    rawMessage &&
    !/prisma|postgres|sql|econnrefused|syntaxerror|typeerror|unexpected token/i.test(rawMessage)
      ? rawMessage
      : fallbackMessage;

  return {
    status,
    code: "BUSINESS_RULE",
    title: status === 400 ? "Please check entered details" : "Request could not be completed",
    message: sanitized,
    fieldErrors,
    retryable: !status || status >= 500,
  };
}

export function fromCaughtError(
  err: unknown,
  fallbackMessage = "Unable to connect to CotLedger. Your entered details are preserved."
): ApiErrorInfo {
  if (err instanceof DOMException && err.name === "AbortError") {
    return {
      code: "TIMEOUT",
      title: "Request timed out",
      message: "The server took too long to respond. Please check the status before retrying financial actions.",
      retryable: true,
    };
  }
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
    return {
      code: "NETWORK",
      title: "Connection lost",
      message: "Unable to reach the server. Check your local connection and try again.",
      retryable: true,
    };
  }
  if (err instanceof Error) {
    return classifyClientError(undefined, err.message, fallbackMessage);
  }
  return classifyClientError(undefined, undefined, fallbackMessage);
}

export async function readApiResponse<T = Record<string, unknown>>(
  res: Response,
  fallbackError?: string
): Promise<{ ok: true; data: T } | { ok: false; error: ApiErrorInfo }> {
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = (await res.json()) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (res.ok) {
    return { ok: true, data: (parsed ?? {}) as T };
  }

  const rawMsg = typeof parsed?.error === "string" ? parsed.error : undefined;
  const fieldErrors =
    parsed?.fieldErrors && typeof parsed.fieldErrors === "object"
      ? (parsed.fieldErrors as Record<string, string>)
      : undefined;

  return {
    ok: false,
    error: classifyClientError(res.status, rawMsg, fallbackError, fieldErrors),
  };
}

// Reusable Client Validation Rules
export function isValidIndianMobile(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return /^[6-9]\d{9}$/.test(digits) || (digits.length >= 10 && digits.length <= 13);
}

export function isValidOptionalEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}
