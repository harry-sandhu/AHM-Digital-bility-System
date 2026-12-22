export type Role = "superadmin" | "admin" | "user";

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: Role;
  isActive: boolean;
  biltyAccessPaidAt?: string | null;
  biltyAccessExpiresAt?: string | null;
  biltyAccessAmount?: number;
  biltyAccessFreightAmount?: number | null;
  /** Money credited back (e.g. a lower GST charge); taken off the next payment. */
  creditBalance?: number;
  /** Set by a superadmin; always honored to skip the payment flow. */
  paymentExempt?: boolean;
  /** Whether this admin's own UI may explain *why* (superadmin's call,
   *  independent of the exemption itself). */
  paymentExemptVisible?: boolean;
  /** Present only for a sold-to tenant's users; `undefined` for the
   *  platform's own (AHM) account, which keeps BiltyDocument's hardcoded
   *  default letterhead. */
  tenantLetterhead?: {
    companyName: string;
    address: string;
    phoneNumbers: string;
    gstin: string;
    pan: string;
    email: string;
    bankAccountNo: string;
    bankIfsc: string;
    bankBranch: string;
  } | null;
  /** Which printed bilty layout this user's tenant uses ("ahm" or "kgn").
   *  `undefined` for the platform's own (AHM) account. */
  tenantFormat?: string;
}

export interface AuthPayload {
  token: string;
  user: AuthUser;
}
