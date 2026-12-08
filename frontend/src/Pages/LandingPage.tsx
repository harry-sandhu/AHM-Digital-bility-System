import React from "react";
import { Link } from "react-router-dom";
import BrandMark from "../components/BrandMark";

const FEATURES: Array<{ title: string; description: string }> = [
  {
    title: "Generate a bilty in minutes",
    description:
      "Reserve a consignment number, fill in the details, and your bilty is ready to print - no paperwork, no manual numbering.",
  },
  {
    title: "Scan a bill to auto-fill",
    description:
      "Snap a photo or upload a PDF of the invoice and the form fills itself - lorry number, weight, GSTIN, addresses and more.",
  },
  {
    title: "Original & Duplicate, printed right",
    description:
      "Print the Original and Duplicate copies in one go, formatted to match your existing physical bilty book.",
  },
  {
    title: "Role-based access",
    description:
      "Separate logins for super admin, admin and drivers/users, so everyone sees only what they need to.",
  },
  {
    title: "Nothing gets lost",
    description:
      "Every change to a printed or expired bilty keeps the earlier version as a backup, automatically.",
  },
  {
    title: "GST handled for you",
    description:
      "Freight-based pricing and GST charge-sharing are worked out automatically as you fill the form.",
  },
];

const AUDIENCE: Array<{ title: string; description: string }> = [
  {
    title: "Transporters",
    description: "Run your whole fleet's paperwork from one place - generate, track and print every bilty you issue.",
  },
  {
    title: "Drivers",
    description: "Get your bilty filled out and printed fast, right before you're on the road.",
  },
  {
    title: "Businesses",
    description: "Shippers and consignors who need a reliable, professional consignment note for every dispatch.",
  },
];

const LandingPage: React.FC = () => {
  return (
    <div className="page-shell">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <BrandMark compact dark />
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              Log In
            </Link>
            <Link
              to="/signup"
              className="rounded-2xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-4 pb-16 pt-16 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex rounded-pill bg-accent-50 px-3 py-1 text-xs font-semibold text-accent-700">
              For Transporters, Drivers &amp; Businesses
            </p>
            <h1 className="mt-5 font-display text-display-lg text-slate-900 sm:text-5xl">
              Digital bilty, done right.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600">
              AHM Bilty System replaces pen-and-paper consignment notes with a fast, accurate digital
              workflow - generate, scan, print, and keep every bilty backed up, without changing how
              your business already works.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/signup"
                className="rounded-2xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700"
              >
                Get Started
              </Link>
              <Link
                to="/login"
                className="rounded-2xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                I already have an account
              </Link>
            </div>
          </div>
        </section>

        {/* Who it's for */}
        <section className="mx-auto max-w-7xl px-4 pb-16">
          <div className="grid gap-4 sm:grid-cols-3">
            {AUDIENCE.map((item) => (
              <div key={item.title} className="card p-6">
                <h3 className="text-lg font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto max-w-7xl px-4 pb-16">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-display-md text-slate-900">Everything your bilty needs</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              Built around the same bilty format you already use on paper - just faster, and harder to lose.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="card p-6">
                <h3 className="text-base font-bold text-slate-900">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{feature.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-7xl px-4 pb-16">
          <div className="card p-8">
            <h2 className="font-display text-display-md text-slate-900">How it works</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-3">
              {[
                { step: "1", title: "Sign up", description: "Create your account - driver, admin, or business." },
                { step: "2", title: "Fill or scan", description: "Type the details in, or scan the bill to auto-fill the form." },
                { step: "3", title: "Print & go", description: "Print the Original and Duplicate, ready for the road." },
              ].map((item) => (
                <div key={item.step} className="flex gap-4">
                  <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                    {item.step}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA band */}
        <section className="mx-auto max-w-7xl px-4 pb-20">
          <div className="rounded-card bg-brand-900 px-8 py-12 text-center text-white shadow-panel-lg">
            <h2 className="font-display text-display-md">Ready to go digital?</h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-brand-100">
              Sign up and generate your first bilty today.
            </p>
            <div className="mt-6">
              <Link
                to="/signup"
                className="inline-flex rounded-2xl bg-white px-6 py-3 text-sm font-semibold text-brand-900 shadow-lg transition hover:bg-brand-50"
              >
                Create your account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6 text-center text-xs text-slate-500">
          &copy; {new Date().getFullYear()} AHM Transport Service. All rights reserved.
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
