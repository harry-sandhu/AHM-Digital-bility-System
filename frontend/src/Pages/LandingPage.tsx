import React from "react";
import { Link } from "react-router-dom";
import BrandMark from "../components/BrandMark";
import "./LandingPage.css";

const AUDIENCE: Array<{ no: string; title: string; description: string; ink: string }> = [
  {
    no: "01",
    title: "Transporters",
    description: "Run your whole fleet's paperwork from one place - generate, track and print every bilty you issue.",
    ink: "text-brand-700",
  },
  {
    no: "02",
    title: "Drivers",
    description: "Get your bilty filled out and printed fast, right before you're back on the road.",
    ink: "text-danger-600",
  },
  {
    no: "03",
    title: "Businesses",
    description: "Shippers and consignors who need a proper, reliable consignment note for every dispatch.",
    ink: "text-accent-600",
  },
];

const FEATURES: Array<{ title: string; description: string }> = [
  {
    title: "Generate a bilty in minutes",
    description: "Reserve a consignment number, fill in the details, and it's ready to print - no manual numbering, no re-typing.",
  },
  {
    title: "Scan a bill to auto-fill",
    description: "Photograph or upload the invoice and the form fills itself - lorry number, weight, GSTIN, addresses and more.",
  },
  {
    title: "Original & Duplicate, printed right",
    description: "Print both copies in one go, formatted to match the physical bilty book your drivers already carry.",
  },
  {
    title: "Nothing gets lost",
    description: "Every change to a printed or expired bilty keeps the earlier version as a backup, automatically.",
  },
  {
    title: "Works right from a phone",
    description: "Fill in and print a bilty from a phone at the loading point - no computer needed, no waiting till you're back at the office.",
  },
  {
    title: "GST handled for you",
    description: "Freight pricing and GST charge-sharing are worked out as you fill the form, not after.",
  },
];

const STEPS: Array<{ n: string; title: string; description: string }> = [
  { n: "1", title: "Sign up", description: "Create your account as a driver, admin, or business." },
  { n: "2", title: "Fill or scan", description: "Type the details in, or scan the bill and let it fill itself." },
  { n: "3", title: "Print & go", description: "Print the Original and Duplicate, ready for the road." },
];

function tornEdgePath(width = 1440, height = 34, teeth = 56): string {
  const step = width / teeth;
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let d = `M0,${height} `;
  for (let i = 0; i <= teeth; i += 1) {
    const x = Math.round(i * step);
    const y = i % 2 === 0 ? height - 14 - Math.round(rand() * 10) : height - 4 - Math.round(rand() * 6);
    d += `L${x},${y} `;
  }
  d += `L${width},${height} Z`;
  return d;
}

const TORN_PATH = tornEdgePath();

const TearStrip: React.FC<{ toward: "paper" | "highway" }> = ({ toward }) => (
  <svg
    className={`landing-tear landing-tear--to-${toward}`}
    viewBox="0 0 1440 34"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path d={TORN_PATH} />
  </svg>
);

/* Bird's-eye (top-down) traffic, matching the overhead view of the lane
   it drives on - the way it reads on a map, not a side elevation. */
const TruckSilhouette: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 44 18" className={className} aria-hidden="true">
    <rect x="1" y="2" width="26" height="12.5" rx="2" fill="#fdfbf5" stroke="#0d141c" strokeWidth="1" />
    <rect x="3" y="2" width="22" height="12.5" fill="none" stroke="#0d141c" strokeWidth="0.6" strokeDasharray="3 2.5" opacity="0.5" />
    <rect x="27" y="4" width="14" height="10.5" rx="2" fill="#c3cad4" stroke="#0d141c" strokeWidth="1" />
    <rect x="33.5" y="6" width="6" height="6.5" rx="1" fill="#1a222c" />
    <rect x="40.5" y="7.5" width="2.5" height="3.5" rx="0.6" fill="#f5720f" />
  </svg>
);

const CarSilhouette: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 28 16" className={className} aria-hidden="true">
    <rect x="1.5" y="3" width="23" height="10" rx="4" fill="#dfe3e8" stroke="#0d141c" strokeWidth="1" />
    <rect x="9" y="4.5" width="10" height="7" rx="2" fill="#1a222c" opacity="0.85" />
    <rect x="24.5" y="6.5" width="2.2" height="3" rx="0.6" fill="#f5720f" />
  </svg>
);

const AutoSilhouette: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 20 16" className={className} aria-hidden="true">
    <rect x="2" y="2" width="14" height="12" rx="3.5" fill="#f2c14e" stroke="#0d141c" strokeWidth="1" />
    <rect x="8.5" y="4" width="6" height="8" rx="1.5" fill="#1a222c" opacity="0.8" />
    <rect x="16" y="6.5" width="2" height="3" rx="0.6" fill="#f5720f" />
  </svg>
);

const HighwayLane: React.FC<{ overlay?: boolean }> = ({ overlay = false }) => (
  <div className={`landing-highway__lane ${overlay ? "landing-highway__lane--overlay" : ""}`} aria-hidden="true">
    <div className="landing-highway__traffic landing-highway__traffic--top">
      <TruckSilhouette className="landing-highway__truck landing-highway__truck--1" />
      <CarSilhouette className="landing-highway__truck landing-highway__truck--2" />
    </div>
    <div className="landing-highway__median" />
    <div className="landing-highway__traffic landing-highway__traffic--bottom">
      <AutoSilhouette className="landing-highway__truck landing-highway__truck--1" />
      <TruckSilhouette className="landing-highway__truck landing-highway__truck--2" />
    </div>
  </div>
);

const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-paper-50">
      {/* Hero */}
      <div className="landing-highway relative">
        <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-4 py-5">
          <BrandMark compact />
          <div className="flex items-center gap-3">
            <Link
              to="/raasta-check"
              className="hidden rounded-2xl border border-white/25 px-4 py-2 text-sm font-semibold text-white transition hover:border-white/45 hover:bg-white/5 sm:inline-flex"
            >
              Raasta Check
            </Link>
            <Link
              to="/login"
              className="rounded-2xl border border-white/25 px-4 py-2 text-sm font-semibold text-white transition hover:border-white/45 hover:bg-white/5"
            >
              Log In
            </Link>
            <Link
              to="/signup"
              className="rounded-2xl bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-black/20 transition hover:bg-accent-600"
            >
              Sign Up
            </Link>
          </div>
        </header>

        <section className="relative z-10 mx-auto max-w-5xl px-4 pb-20 pt-10 text-center sm:pt-16">
          <h1 className="font-display text-[clamp(2.25rem,6vw,3.75rem)] font-bold leading-[1.05] text-white">
            Digital bilty,
            <br />
            done right.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-paper-100/90">
            Apnibilty replaces the pen-and-carbon-paper consignment note with a fast, accurate
            digital one - built for transporters, drivers and businesses who still need it to look and
            work like the bilty book they already trust.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/signup"
              className="rounded-2xl bg-accent-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-black/25 transition hover:bg-accent-600"
            >
              Create your account
            </Link>
            <Link
              to="/login"
              className="rounded-2xl border border-white/25 px-6 py-3 text-sm font-semibold text-white transition hover:border-white/45 hover:bg-white/5"
            >
              I already have an account
            </Link>
          </div>
          <p className="mt-6 text-sm text-paper-100/70">
            Not ready to sign up?{" "}
            <Link to="/raasta-check" className="font-semibold text-white underline underline-offset-4">
              Try Raasta Check
            </Link>{" "}
            - free weather &amp; route tool, no account needed.
          </p>
        </section>

        <HighwayLane overlay />
      </div>
      <TearStrip toward="paper" />

      <main className="landing-ledger">
        {/* Who it's for */}
        <section className="mx-auto max-w-7xl px-4 py-16">
          <h2 className="font-display text-display-md text-center text-slate-900">Built for the whole run</h2>
          <div className="mx-auto mt-12 grid max-w-4xl gap-10 sm:grid-cols-3">
            {AUDIENCE.map((item, i) => (
              <div
                key={item.title}
                className="flex flex-col items-center text-center"
                style={{ transform: `rotate(${i === 0 ? -3 : i === 1 ? 2 : -2}deg)` }}
              >
                <div className={`stamp flex h-36 w-36 flex-col items-center justify-center p-4 ${item.ink}`}>
                  <p className="font-display text-base font-bold leading-tight">{item.title}</p>
                  <p className="mt-1 text-[11px] tracking-wide opacity-70">No. {item.no}</p>
                </div>
                <p className="mt-5 max-w-[14rem] text-sm leading-6 text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto max-w-5xl px-4 py-16">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-display text-display-md text-slate-900">Everything the bilty needs</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              The same form your drivers already know, just faster to fill and harder to lose.
            </p>
          </div>
          <div className="mt-10 grid gap-x-10 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="flex gap-4 border-b border-dashed border-paper-200 py-5">
                <div className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded border-2 border-brand-600 text-brand-600">
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current">
                    <path d="M13.5 3.5 6 11l-3.5-3.5 1.06-1.06L6 8.88l6.44-6.44z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{feature.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-5xl px-4 pb-20">
          <div className="rounded-card border border-paper-200 bg-white/70 p-8 shadow-panel">
            <h2 className="font-display text-display-md text-slate-900">How it works</h2>
            <div className="mt-8 grid gap-8 sm:grid-cols-3">
              {STEPS.map((item) => (
                <div key={item.n} className="flex gap-4">
                  <div className="flex h-11 w-11 flex-none items-center justify-center border-2 border-slate-900 font-display text-lg font-bold text-slate-900">
                    {item.n}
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
      </main>

      <TearStrip toward="highway" />
      <div className="landing-highway relative">
        <section className="relative z-10 mx-auto max-w-3xl px-4 py-16 text-center">
          <h2 className="font-display text-display-md text-white">Ready to go digital?</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-paper-100/90">
            Sign up and generate your first bilty today.
          </p>
          <div className="mt-7">
            <Link
              to="/signup"
              className="inline-flex rounded-2xl bg-accent-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-black/25 transition hover:bg-accent-600"
            >
              Create your account
            </Link>
          </div>
        </section>
        <HighwayLane />
        <footer className="relative z-10 border-t border-white/10">
          <div className="mx-auto max-w-7xl px-4 py-6 text-center text-xs text-paper-100/60">
            &copy; {new Date().getFullYear()} Apnibilty. All rights reserved.
          </div>
        </footer>
      </div>
    </div>
  );
};

export default LandingPage;
