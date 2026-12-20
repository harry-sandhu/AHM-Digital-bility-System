import axiosInstance from "../utils/axiosInstance";
import type { AuthPayload } from "../types/auth";

export type TenantLetterheadInput = {
  companyName: string;
  address: string;
  phoneNumbers: string;
  gstin: string;
  pan: string;
  email: string;
  bankAccountNo: string;
  bankIfsc: string;
  bankBranch: string;
};

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  inviteToken: string;
  inviteUrl: string;
  inviteUsed: boolean;
  monthlyFee: number;
  trialEndsAt: string | null;
  subscriptionPaidUntil: string | null;
  locked: boolean;
};

export const listTenants = () => axiosInstance.get<Tenant[]>("/tenants");

export const createTenant = (data: {
  name: string;
  slug: string;
  monthlyFee?: number;
  letterhead: TenantLetterheadInput;
}) => axiosInstance.post<{ tenant: Tenant; inviteUrl: string }>("/tenants", data);

export const getTenantInvite = (token: string) =>
  axiosInstance.get<{ tenantName: string }>(`/tenants/invite/${token}`);

export const acceptTenantInvite = (
  token: string,
  data: { name: string; phone: string; password: string }
) => axiosInstance.post<AuthPayload>(`/tenants/invite/${token}/accept`, data);

export const getSubscriptionStatus = () =>
  axiosInstance.get<Tenant>("/tenants/subscription/status");

export const createSubscriptionPayLink = () =>
  axiosInstance.post<{ paymentLinkUrl: string; linkId: string }>(
    "/tenants/subscription/pay-link"
  );
