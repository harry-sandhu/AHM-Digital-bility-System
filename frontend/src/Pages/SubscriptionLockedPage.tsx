import React, { useEffect, useState } from "react";
import {
  createSubscriptionPayLink,
  getSubscriptionStatus,
  type Tenant,
} from "../api/tenantsApi";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getApiErrorMessage } from "../utils/apiError";

/** Shown to every user (any role) under a tenant once its trial/paid
 *  period has lapsed. Only the tenant's own superadmin can actually pay;
 *  an admin/user just sees the status and is told to contact them. */
const SubscriptionLockedPage: React.FC = () => {
  const { user, logout } = useAuth();
  const { showError } = useToast();
  const [status, setStatus] = useState<Tenant | null>(null);
  const [isPaying, setIsPaying] = useState(false);

  useEffect(() => {
    getSubscriptionStatus()
      .then((res) => setStatus(res.data))
      .catch(() => {
        /* status is best-effort here; the page still explains the lock either way */
      });
  }, []);

  const handlePay = async () => {
    setIsPaying(true);
    try {
      const response = await createSubscriptionPayLink();
      window.location.href = response.data.paymentLinkUrl;
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not start payment. Please try again."));
    } finally {
      setIsPaying(false);
    }
  };

  const isSuperadmin = user?.role === "superadmin";

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="card w-full max-w-md p-8 text-center">
        <h1 className="text-xl font-bold text-slate-900">Subscription payment required</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          {status?.monthlyFee
            ? `Your Apnibilty subscription (₹${status.monthlyFee}/month) needs to be renewed to keep using your account.`
            : "Your Apnibilty subscription needs to be renewed to keep using your account."}
        </p>

        {isSuperadmin ? (
          <button
            type="button"
            onClick={handlePay}
            disabled={isPaying}
            className="mt-6 w-full rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {isPaying ? "Opening payment..." : "Pay now"}
          </button>
        ) : (
          <p className="mt-6 rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Please ask your account's superadmin to renew the subscription.
          </p>
        )}

        <button
          type="button"
          onClick={logout}
          className="mt-4 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          Log out
        </button>
      </div>
    </div>
  );
};

export default SubscriptionLockedPage;
