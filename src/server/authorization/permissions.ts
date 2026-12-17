import { UserRole } from "@prisma/client";

export const PERMISSIONS = {
  VIEW_DASHBOARD: "VIEW_DASHBOARD",
  VIEW_TENANTS: "VIEW_TENANTS",
  CREATE_TENANT: "CREATE_TENANT",
  EDIT_TENANT: "EDIT_TENANT",
  ALLOCATE_BED: "ALLOCATE_BED",
  TRANSFER_BED: "TRANSFER_BED",
  RECORD_PAYMENT: "RECORD_PAYMENT",
  REVERSE_PAYMENT: "REVERSE_PAYMENT",
  GENERATE_RENT: "GENERATE_RENT",
  CREATE_ELECTRICITY_BILL: "CREATE_ELECTRICITY_BILL",
  UPLOAD_DOCUMENT: "UPLOAD_DOCUMENT",
  VERIFY_DOCUMENT: "VERIFY_DOCUMENT",
  VIEW_SENSITIVE_DOCUMENTS: "VIEW_SENSITIVE_DOCUMENTS",
  DELETE_DOCUMENT: "DELETE_DOCUMENT",
  MANAGE_NOTICES: "MANAGE_NOTICES",
  PREPARE_CHECKOUT: "PREPARE_CHECKOUT",
  APPROVE_EARLY_CHECKOUT: "APPROVE_EARLY_CHECKOUT",
  OVERRIDE_SETTLEMENT: "OVERRIDE_SETTLEMENT",
  APPROVE_DEPOSIT_REFUND: "APPROVE_DEPOSIT_REFUND",
  RECORD_DEPOSIT_REFUND: "RECORD_DEPOSIT_REFUND",
  RECORD_EXPENSE: "RECORD_EXPENSE",
  MANAGE_COMPLAINTS: "MANAGE_COMPLAINTS",
  MANAGE_MAINTENANCE: "MANAGE_MAINTENANCE",
  SEND_REMINDERS: "SEND_REMINDERS",
  VIEW_REPORTS: "VIEW_REPORTS",
  EXPORT_REPORTS: "EXPORT_REPORTS",
  VIEW_AUDIT_LOGS: "VIEW_AUDIT_LOGS",
  MANAGE_FAMILY_ACCOUNTS: "MANAGE_FAMILY_ACCOUNTS",
  MANAGE_SETTINGS: "MANAGE_SETTINGS",
  MANAGE_FINANCIAL_POLICIES: "MANAGE_FINANCIAL_POLICIES",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const DEFAULT_FAMILY_PERMISSIONS: Record<PermissionKey, boolean> = {
  VIEW_DASHBOARD: true,
  VIEW_TENANTS: true,
  CREATE_TENANT: true,
  EDIT_TENANT: true,
  ALLOCATE_BED: true,
  TRANSFER_BED: true,
  RECORD_PAYMENT: true,
  REVERSE_PAYMENT: false, // Owner only by default
  GENERATE_RENT: true,
  CREATE_ELECTRICITY_BILL: true,
  UPLOAD_DOCUMENT: true,
  VERIFY_DOCUMENT: false,
  VIEW_SENSITIVE_DOCUMENTS: false, // Owner only by default
  DELETE_DOCUMENT: false,
  MANAGE_NOTICES: true,
  PREPARE_CHECKOUT: true,
  APPROVE_EARLY_CHECKOUT: false, // Owner only by default
  OVERRIDE_SETTLEMENT: false, // Owner only by default
  APPROVE_DEPOSIT_REFUND: false, // Owner only by default
  RECORD_DEPOSIT_REFUND: false,
  RECORD_EXPENSE: true,
  MANAGE_COMPLAINTS: true,
  MANAGE_MAINTENANCE: true,
  SEND_REMINDERS: true,
  VIEW_REPORTS: true,
  EXPORT_REPORTS: false,
  VIEW_AUDIT_LOGS: false,
  MANAGE_FAMILY_ACCOUNTS: false,
  MANAGE_SETTINGS: false,
  MANAGE_FINANCIAL_POLICIES: false,
};

export const CONFIGURABLE_FAMILY_PERMISSIONS: Array<{
  key: PermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: PERMISSIONS.CREATE_TENANT,
    label: "Onboard & add tenants",
    description: "Create draft or active tenant profiles and allocate vacant beds.",
  },
  {
    key: PERMISSIONS.RECORD_PAYMENT,
    label: "Record rent & deposit payments",
    description: "Log cash, UPI, or bank transfer payments and generate receipts.",
  },
  {
    key: PERMISSIONS.CREATE_ELECTRICITY_BILL,
    label: "Enter & allocate electricity bills",
    description: "Enter monthly bills and generate equal tenant shares.",
  },
  {
    key: PERMISSIONS.UPLOAD_DOCUMENT,
    label: "Upload verification documents",
    description: "Upload tenant photos, company IDs, and payment proofs.",
  },
  {
    key: PERMISSIONS.VIEW_SENSITIVE_DOCUMENTS,
    label: "Access sensitive identity documents",
    description: "View masked Aadhaar, police verification, and agreements.",
  },
  {
    key: PERMISSIONS.VERIFY_DOCUMENT,
    label: "Verify or reject documents",
    description: "Mark uploaded tenant documents as verified or rejected.",
  },
  {
    key: PERMISSIONS.MANAGE_NOTICES,
    label: "Record & update vacating notices",
    description: "Log 1-month vacating notices and prepare checkout calculations.",
  },
  {
    key: PERMISSIONS.RECORD_EXPENSE,
    label: "Record property expenses",
    description: "Log cleaning, repairs, electricity provider payments, and maintenance.",
  },
  {
    key: PERMISSIONS.EXPORT_REPORTS,
    label: "Export financial reports (CSV/XLSX/PDF)",
    description: "Download financial and operational reports.",
  },
];

export interface AuthContextUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: "INVITED" | "ACTIVE" | "REVOKED";
  propertyId: string;
  mfaEnabled: boolean;
  permissions: Record<string, boolean>;
}

export function hasPermission(user: AuthContextUser, permission: PermissionKey): boolean {
  if (user.status !== "ACTIVE") return false;
  if (user.role === "OWNER") return true;
  if (permission in user.permissions) {
    return Boolean(user.permissions[permission]);
  }
  return DEFAULT_FAMILY_PERMISSIONS[permission] ?? false;
}

export function assertPermission(user: AuthContextUser, permission: PermissionKey): void {
  if (!hasPermission(user, permission)) {
    throw new AuthorizationError(`Forbidden: missing required permission (${permission})`);
  }
}

export function assertOwner(user: AuthContextUser): void {
  if (user.status !== "ACTIVE" || user.role !== "OWNER") {
    throw new AuthorizationError("Forbidden: only the property owner can perform this action");
  }
}

export class AuthorizationError extends Error {
  readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export class AuthenticationError extends Error {
  readonly statusCode = 401;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
  }
}
