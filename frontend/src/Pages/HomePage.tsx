import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import BiltyList from "../components/BiltyList";
import { useAuth } from "../context/AuthContext";
import { BILTY_TERMS_ACCEPTED_KEY } from "../constants/terms";
import { clearBiltyDraft, readBiltyDraft } from "../utils/biltyDraft";
import { hasActiveBiltyAccess } from "../utils/biltyAccess";
import { getSubscriptionStatus, type Tenant } from "../api/tenantsApi";

const HomePage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const hasAcceptedTerms =
    sessionStorage.getItem(BILTY_TERMS_ACCEPTED_KEY) === "true";
  const paymentDeadline = user?.biltyAccessExpiresAt
    ? new Date(user.biltyAccessExpiresAt)
    : null;
  const hasActivePayment = hasActiveBiltyAccess(user);
  const paymentAmount = user?.biltyAccessAmount || 200;
  // Today's draft bilty has already been printed — "Continue" would just
  // reopen a finished, locked bilty, so offer a fresh one instead.
  const draft = readBiltyDraft(user?.id);
  const lastBiltyDone = Boolean(draft?.hasSavedBilty && draft?.printedAt);

  const [subscription, setSubscription] = useState<Tenant | null>(null);
  useEffect(() => {
    if (!user?.tenantLetterhead) return;
    getSubscriptionStatus()
      .then((res) => setSubscription(res.data))
      .catch(() => {
        /* best-effort banner; absence just leaves the card out */
      });
  }, [user?.tenantLetterhead]);

  const handleStartBiltyFlow = () => {
    if (hasActivePayment && lastBiltyDone) {
      sessionStorage.removeItem(BILTY_TERMS_ACCEPTED_KEY);
      clearBiltyDraft(user?.id);
      navigate("/bilty/terms");
      return;
    }

    if (!hasAcceptedTerms) {
      // Terms acceptance lives in sessionStorage and can get evicted (new tab,
      // backgrounded app, restart) independently of whether a draft exists —
      // re-accepting terms must never destroy a draft as a side effect.
      navigate("/bilty/terms");
      return;
    }

    if (!hasActivePayment) {
      navigate("/bilty/payment");
      return;
    }

    navigate("/bilty");
  };

  const cards = [
    {
      title: "Role",
      value: user?.role ? user.role.toUpperCase() : "—",
      description: "Your access level in Apnibilty.",
    },
    {
      title: "Workflow",
      value: "2 Pages",
      description: "Generated bilty includes an attached terms & conditions page.",
    },
    {
      title: "Mode",
      value: "Digital + Download",
      description: "Create digitally and download as PDF or PNG whenever needed.",
    },
    {
      title: "Payment",
      value: hasActivePayment ? (paymentDeadline ? "Active" : "Exempt") : "From ₹200",
      description: hasActivePayment
        ? paymentDeadline
          ? `Bilty access is active until ${paymentDeadline.toLocaleString()}.`
          : "You don't need to pay for bilty access."
        : "Payment is required before bilty number generation.",
    },
    ...(user?.tenantLetterhead && subscription
      ? [
          {
            title: "Subscription",
            value: subscription.locked
              ? "Locked"
              : subscription.subscriptionPaidUntil
                ? "Active"
                : "Trial",
            description: subscription.locked
              ? "Payment is overdue — visit the subscription page to pay."
              : subscription.subscriptionPaidUntil
                ? `Paid through ${new Date(subscription.subscriptionPaidUntil).toLocaleDateString()}.`
                : subscription.trialEndsAt
                  ? `Free trial until ${new Date(subscription.trialEndsAt).toLocaleDateString()}.`
                  : "Free trial active.",
          },
        ]
      : []),
  ];

  return (
    <div className="page-shell">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <section className="card overflow-hidden p-6 md:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className="inline-flex rounded-pill bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                Dashboard
              </p>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                Welcome back, {user?.name}
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600">
                {user?.role === "superadmin" &&
                  "Create admin accounts, monitor users, disable normal users when required, and oversee all bilty activity from one place."}
                {user?.role === "admin" &&
                  "Review all users and bilty records, and support transport operations with a faster digital workflow."}
                {user?.role === "user" &&
                  (hasActivePayment
                    ? "Create your bilty after accepting the terms & conditions, save it digitally, and print the bilty with its terms & conditions anytime."
                    : "Create your bilty after accepting the terms & conditions, complete payment, save it digitally, and print the bilty with its terms & conditions anytime.")}
              </p>
              <div className="mt-6 rounded-card border border-brand-100 bg-brand-50 px-5 py-4 text-sm leading-6 text-brand-800">
                {hasActivePayment ? (
                  paymentDeadline ? (
                    <span>
                      Bilty access is active for ₹{paymentAmount}. Please fill and save the bilty before{" "}
                      {paymentDeadline.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
                    </span>
                  ) : (
                    <span>You don't need to pay for bilty access — go ahead and create a bilty.</span>
                  )
                ) : (
                  <span>
                    Next step: review the terms, pay ₹{paymentAmount}, then generate the bilty number.
                  </span>
                )}
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  onClick={handleStartBiltyFlow}
                  className="rounded-2xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700"
                >
                  {hasActivePayment && !lastBiltyDone ? "Continue Bilty Flow" : "Start New Bilty"}
                </button>
                {user?.role === "superadmin" && (
                  <button
                    onClick={() => navigate("/users")}
                    className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    View Users
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {cards.map((card) => (
                <div
                  key={card.title}
                  className="overflow-hidden rounded-card border border-slate-200 bg-white/90 p-5 shadow-sm"
                >
                  <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {card.title}
                  </p>
                  <p
                    className={`mt-2 break-words font-bold text-slate-900 ${
                      card.value.length > 8 ? "text-lg" : "text-2xl"
                    }`}
                  >
                    {card.value}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{card.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-8">
          <BiltyList />
        </div>
      </div>
    </div>
  );
};

export default HomePage;
