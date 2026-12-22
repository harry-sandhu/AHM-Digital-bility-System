import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { purchaseBiltyAccess } from "../api/biltyApi";
import { getApiErrorMessage } from "../utils/apiError";
import { BILTY_TERMS_ACCEPTED_KEY } from "../constants/terms";
import { getBiltyAccessAmount } from "../utils/biltyPricing";
import { hasActiveBiltyAccess } from "../utils/biltyAccess";

const formatDeadline = (deadline?: string | null) => {
  if (!deadline) {
    return "today's midnight";
  }

  return new Date(deadline).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const BiltyPaymentPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const { showError } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [freightAmount, setFreightAmount] = useState("");
  const hasActivePayment = hasActiveBiltyAccess(user);
  const parsedFreightAmount = Number(freightAmount);
  const hasValidFreightAmount = Number.isFinite(parsedFreightAmount) && parsedFreightAmount > 0;
  const amount = hasValidFreightAmount
    ? getBiltyAccessAmount(parsedFreightAmount)
    : 200;

  // Credit from earlier (e.g. a lower GST charge) is taken off a new payment.
  const creditAvailable = user?.creditBalance ?? 0;
  const creditApplied = hasActivePayment ? 0 : Math.min(creditAvailable, amount);
  const amountToPay = amount - creditApplied;

  if (sessionStorage.getItem(BILTY_TERMS_ACCEPTED_KEY) !== "true") {
    return <Navigate to="/bilty/terms" replace />;
  }

  // Tenants (and anyone else already exempt) never pay per bilty - showing
  // them this screen at all would just be a pointless pass-through.
  if (hasActivePayment) {
    return <Navigate to="/bilty" replace />;
  }

  const handleContinue = async () => {
    if (!hasValidFreightAmount) {
      showError("Enter a valid freight amount greater than zero.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await purchaseBiltyAccess(parsedFreightAmount);
      updateUser(response.data.user);
      navigate("/bilty");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to activate bilty access"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-shell">
      <Navbar />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="card p-6">
            <p className="inline-flex rounded-pill bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              Bilty Payment Step
            </p>
            <h1 className="mt-4 text-3xl font-bold text-slate-900">
              Pay before bilty generation.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600">
              Complete the payment first, then the system will reserve your bilty number. After that, you must fill and save the bilty before midnight.
            </p>
          </div>

          <div className="card p-6">
            <h2 className="text-xl font-semibold text-slate-900">Payment summary</h2>
            <div className="mt-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
              <label className="text-sm font-semibold text-slate-700" htmlFor="freight-amount">
                Freight amount
              </label>
              <input
                id="freight-amount"
                type="number"
                min="0.01"
                step="0.01"
                value={freightAmount}
                onChange={(event) => setFreightAmount(event.target.value)}
                placeholder="Enter freight amount"
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
              />
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                Bilty charge
              </p>
              <p className="mt-2 text-3xl font-bold text-slate-900">₹{amount}</p>
              {creditApplied > 0 ? (
                <p className="mt-2 text-sm font-medium text-success-700">
                  Credit from earlier: −₹{creditApplied}. You pay ₹{amountToPay}.
                </p>
              ) : null}
              <p className="mt-3 text-sm leading-6 text-slate-600">
                This payment unlocks bilty generation for today.
              </p>
              <p className="mt-3 text-sm font-medium text-accent-700">
                Deadline: {formatDeadline(user?.biltyAccessExpiresAt)}
              </p>
            </div>

            <button
              onClick={handleContinue}
              disabled={isSubmitting}
              className="mt-6 w-full rounded-2xl bg-brand-600 px-4 py-3 font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-brand-300"
            >
              {isSubmitting
                ? "Activating payment..."
                : hasActivePayment
                  ? "Continue to Bilty"
                  : "Pay & Continue"}
            </button>

            <button
              onClick={() => navigate("/bilty/terms")}
              className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Review Terms Again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BiltyPaymentPage;
