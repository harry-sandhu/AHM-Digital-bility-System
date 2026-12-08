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
}

export interface AuthPayload {
  token: string;
  user: AuthUser;
}
