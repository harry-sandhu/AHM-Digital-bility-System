import type { AuthUser } from "../types/auth";

/**
 * Whether this user can generate a bilty right now without paying again.
 * Superadmin is always exempt (same reasoning as every other superadmin
 * override in this app — they already bypass printed/expired locks, so
 * they shouldn't be stuck paying daily just to support the system). A
 * regular admin is exempt only when a superadmin has explicitly marked
 * them so. Everyone else needs an unexpired paid window.
 */
export const hasActiveBiltyAccess = (
  user: Pick<AuthUser, "role" | "paymentExempt" | "biltyAccessExpiresAt" | "tenantLetterhead"> | null | undefined
) => {
  if (!user) {
    return false;
  }

  // Sold-to tenants (any role) never have the per-bilty payment feature at
  // all — they pay a platform subscription instead. `tenantLetterhead` is
  // only ever set for a tenant's own users.
  if (user.role === "superadmin" || user.paymentExempt || user.tenantLetterhead) {
    return true;
  }

  const deadline = user.biltyAccessExpiresAt ? new Date(user.biltyAccessExpiresAt) : null;
  return Boolean(deadline && deadline.getTime() >= Date.now());
};

/**
 * Whether this user never goes through the live per-bilty payment screen at
 * all (as opposed to currently having an unexpired paid window, which
 * `hasActiveBiltyAccess` also covers for a normal paying user). Distinct
 * from that check because `biltyAccessFreightAmount` is only ever fresh for
 * someone who actually just paid - for a structurally exempt user it's a
 * frozen leftover from whenever it was last set, so callers that would
 * otherwise carry that value forward (e.g. pre-filling a new bilty's
 * freight field) need to know specifically not to for this group.
 */
export const isStructurallyPaymentExempt = (
  user: Pick<AuthUser, "role" | "paymentExempt" | "tenantLetterhead"> | null | undefined
) => Boolean(user && (user.role === "superadmin" || user.paymentExempt || user.tenantLetterhead));
