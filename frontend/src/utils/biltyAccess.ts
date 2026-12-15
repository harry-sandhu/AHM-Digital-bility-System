import type { AuthUser } from "../types/auth";

/**
 * Whether this user can generate a bilty right now without paying again.
 * Superadmin is always exempt (same reasoning as every other superadmin
 * override in this app — they already bypass printed/expired locks, so
 * they shouldn't be stuck paying daily just to support the system). A
 * regular admin is exempt only when a superadmin has explicitly marked
 * them so. Everyone else needs an unexpired paid window.
 */
export const hasActiveBiltyAccess = (user: Pick<AuthUser, "role" | "paymentExempt" | "biltyAccessExpiresAt"> | null | undefined) => {
  if (!user) {
    return false;
  }

  if (user.role === "superadmin" || user.paymentExempt) {
    return true;
  }

  const deadline = user.biltyAccessExpiresAt ? new Date(user.biltyAccessExpiresAt) : null;
  return Boolean(deadline && deadline.getTime() >= Date.now());
};
