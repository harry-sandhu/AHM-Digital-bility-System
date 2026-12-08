import React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import BiltyForm from "../components/BiltyForm";
import { useAuth } from "../context/AuthContext";
import { BILTY_TERMS_ACCEPTED_KEY } from "../constants/terms";

const BiltyPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const hasAcceptedTerms = sessionStorage.getItem(BILTY_TERMS_ACCEPTED_KEY) === "true";
  const paymentDeadline = user?.biltyAccessExpiresAt
    ? new Date(user.biltyAccessExpiresAt)
    : null;
  const hasActivePayment = Boolean(
    user?.paymentExempt || (paymentDeadline && paymentDeadline.getTime() >= Date.now())
  );

  if (!hasAcceptedTerms) {
    return <Navigate to="/bilty/terms" replace />;
  }

  if (!hasActivePayment) {
    return <Navigate to="/bilty/payment" replace />;
  }

  return (
    <div className="page-shell">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="card no-print mb-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex rounded-pill bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                Bilty Workspace
              </p>
              <h1 className="mt-3 text-3xl font-bold text-slate-900">Create and save your bilty</h1>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">
                The bilty layout remains the same as your physical format. After payment and saving, you can print the bilty (original and/or duplicate) followed by one page of terms & conditions.
              </p>
            </div>
            <button
              onClick={() => navigate("/bilty/terms")}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Review Terms Again
            </button>
          </div>
        </div>
        {user?.paymentExempt && user?.paymentExemptVisible ? (
          <div className="no-print mb-6 rounded-2xl border border-success-100 bg-success-50 px-4 py-3 text-sm text-success-700 shadow-sm">
            The super admin has waived the bilty payment requirement for your account.
          </div>
        ) : null}
        <BiltyForm />
      </div>
    </div>
  );
};

export default BiltyPage;
