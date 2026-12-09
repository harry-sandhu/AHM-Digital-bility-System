import React from "react";
import { Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";

const SignupPage: React.FC = () => {
  return (
    <AuthShell
      title="Signups are paused"
      subtitle="We're adding phone verification and payments before opening signups back up. Thanks for your patience."
    >
      <div className="card p-8">
        <p className="inline-flex rounded-pill bg-accent-50 px-3 py-1 text-xs font-semibold text-accent-700">
          Temporarily closed
        </p>
        <h2 className="mt-3 text-3xl font-bold text-slate-900">New accounts aren&apos;t open yet</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          We're finishing phone (OTP) verification and payments before letting new users register.
          Please check back soon.
        </p>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:underline">
            Login here
          </Link>
        </p>
      </div>
    </AuthShell>
  );
};

export default SignupPage;
