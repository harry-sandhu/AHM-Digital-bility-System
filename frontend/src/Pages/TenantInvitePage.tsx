import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { acceptTenantInvite, getTenantInvite } from "../api/tenantsApi";
import AuthShell from "../components/AuthShell";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getApiErrorMessage } from "../utils/apiError";
import { normalizePhone } from "../utils/phone";

/** Public page a sold-to transporter opens from the link the platform
 *  owner sends them: confirms which company the invite is for, then lets
 *  them set their own password and starts their 7-day trial. */
const TenantInvitePage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const { login } = useAuth();
  const { showError } = useToast();
  const navigate = useNavigate();

  const [tenantName, setTenantName] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    getTenantInvite(token)
      .then((res) => setTenantName(res.data.tenantName))
      .catch((err) => setLoadError(getApiErrorMessage(err, "This invite link is not valid.")));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!token) return;
    setIsSubmitting(true);
    try {
      const response = await acceptTenantInvite(token, {
        name,
        phone: normalizePhone(phone),
        password,
      });
      login(response.data.token, response.data.user);
      navigate("/");
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not set up your account"));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <AuthShell title="Invite link" subtitle="">
        <div className="card p-8 text-sm text-red-600">{loadError}</div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Set up your account"
      subtitle={
        tenantName
          ? `You've been invited to run ${tenantName} on Apnibilty. Set a password to get started.`
          : "Loading invite details..."
      }
    >
      <form onSubmit={handleSubmit} className="card p-8">
        <div className="mt-2 space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Your name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Phone</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !tenantName}
          className="mt-6 w-full rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
        >
          {isSubmitting ? "Setting up..." : "Create my account"}
        </button>
        <p className="mt-4 text-xs leading-5 text-slate-500">
          You'll get a 7-day free trial, then a monthly subscription fee to keep using Apnibilty.
        </p>
      </form>
    </AuthShell>
  );
};

export default TenantInvitePage;
