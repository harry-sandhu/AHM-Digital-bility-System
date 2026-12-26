import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import {
  createTenant,
  listTenants,
  listLetterheadTemplates,
  createLetterheadTemplate,
  deleteLetterheadTemplate,
  deleteTenant,
  type Tenant,
  type LetterheadTemplate,
} from "../api/tenantsApi";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getApiErrorMessage } from "../utils/apiError";

const emptyLetterhead = {
  companyName: "",
  address: "",
  phoneNumbers: "",
  gstin: "",
  pan: "",
  email: "",
  bankAccountNo: "",
  bankIfsc: "",
  bankBranch: "",
};

/** Platform-owner only: create a new tenant (sold-to transporter) with
 *  their own letterhead, and see every tenant's invite link and
 *  subscription status. */
const TenantsPage: React.FC = () => {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("1000");
  const [letterhead, setLetterhead] = useState(emptyLetterhead);
  const [format, setFormat] = useState("ahm");

  const [templates, setTemplates] = useState<LetterheadTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const response = await listTenants();
      setTenants(response.data);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load tenants"));
    } finally {
      setLoading(false);
    }
  };

  const loadTemplates = async () => {
    try {
      const response = await listLetterheadTemplates();
      setTemplates(response.data);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load letterhead templates"));
    }
  };

  useEffect(() => {
    load();
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const template = templates.find((t) => t.id === templateId);
    if (template) {
      setLetterhead(template.letterhead);
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const response = await createTenant({
        name,
        slug,
        monthlyFee: monthlyFee ? Number(monthlyFee) : undefined,
        letterhead,
        format,
      });
      if (saveAsTemplate) {
        const templateName = newTemplateName.trim() || name;
        try {
          await createLetterheadTemplate({ name: templateName, letterhead });
          await loadTemplates();
        } catch (err) {
          showError(getApiErrorMessage(err, "Tenant created, but saving the template failed"));
        }
      }
      showSuccess(`Tenant created. Invite link: ${response.data.inviteUrl}`);
      setShowForm(false);
      setName("");
      setSlug("");
      setMonthlyFee("1000");
      setLetterhead(emptyLetterhead);
      setFormat("ahm");
      setSelectedTemplateId("");
      setSaveAsTemplate(false);
      setNewTemplateName("");
      await load();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to create tenant"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await deleteLetterheadTemplate(id);
      if (selectedTemplateId === id) setSelectedTemplateId("");
      await loadTemplates();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete template"));
    }
  };

  const handleDeleteTenant = async (tenant: Tenant) => {
    const typed = window.prompt(
      `This permanently deletes "${tenant.name}" and ALL of its data — every user, bilty, contact, group and number range under it. This cannot be undone.\n\nType the tenant's slug "${tenant.slug}" to confirm:`
    );
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== tenant.slug.toUpperCase()) {
      showError("Slug didn't match — tenant not deleted");
      return;
    }
    try {
      await deleteTenant(tenant.id);
      showSuccess(`Tenant "${tenant.name}" deleted`);
      await load();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete tenant"));
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showSuccess("Invite link copied");
    } catch {
      showError("Could not copy — copy it manually");
    }
  };

  // Only the platform owner (not a sold-to tenant's own superadmin) manages
  // tenants — the surest signal available client-side is that a tenant
  // user always carries a `tenantLetterhead`, the platform owner never does.
  if (user?.tenantLetterhead) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Tenants</h1>
            <p className="mt-1 text-sm text-slate-500">
              Transport companies using Apnibilty under their own branding.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            {showForm ? "Cancel" : "New tenant"}
          </button>
        </div>

        {showForm ? (
          <form onSubmit={handleCreate} className="card mt-6 space-y-4 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Tenant name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Slug (bilty number prefix)
                </label>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toUpperCase())}
                  placeholder="e.g. RAJ"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Monthly fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Bilty format (printed layout)
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="ahm">AHM Classic</option>
                  <option value="kgn">KGN Style</option>
                </select>
              </div>
            </div>

            <h3 className="pt-2 text-sm font-semibold text-slate-900">
              Letterhead (printed on this tenant's bilties)
            </h3>

            {templates.length > 0 ? (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Use a saved template
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-1/2"
                >
                  <option value="">— Fill in manually —</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["companyName", "Company name", true],
                  ["address", "Address", true],
                  ["phoneNumbers", "Phone number(s)", true],
                  ["gstin", "GSTIN (optional)", false],
                  ["pan", "PAN (optional)", false],
                  ["email", "Email (optional)", false],
                  ["bankAccountNo", "Bank A/c No. (optional)", false],
                  ["bankIfsc", "Bank IFSC (optional)", false],
                  ["bankBranch", "Bank branch (optional)", false],
                ] as const
              ).map(([field, label, isRequired]) => (
                <div key={field}>
                  <label className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
                  <input
                    required={isRequired}
                    value={letterhead[field]}
                    onChange={(e) => setLetterhead((prev) => ({ ...prev, [field]: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={saveAsTemplate}
                  onChange={(e) => setSaveAsTemplate(e.target.checked)}
                />
                Save this letterhead as a new template
              </label>
              {saveAsTemplate ? (
                <input
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder={`Template name (defaults to "${name || "tenant name"}")`}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-72"
                />
              ) : null}
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {isSaving ? "Creating..." : "Create tenant"}
            </button>
          </form>
        ) : null}

        {templates.length > 0 ? (
          <div className="card mt-6 p-6">
            <h2 className="text-sm font-semibold text-slate-900">Saved letterhead templates</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {templates.map((t) => (
                <li key={t.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-700">{t.name}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(t.id)}
                    className="text-red-600 underline"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="card mt-6 overflow-x-auto p-0">
          {loading ? (
            <p className="p-6 text-sm text-slate-500">Loading...</p>
          ) : tenants.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No tenants yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Fee</th>
                  <th className="px-4 py-3">Invite link</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                    <td className="px-4 py-3">{t.slug}</td>
                    <td className="px-4 py-3 uppercase">{t.format}</td>
                    <td className="px-4 py-3">
                      {t.locked ? (
                        <span className="rounded-pill bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                          Locked
                        </span>
                      ) : !t.inviteUsed ? (
                        <span className="rounded-pill bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          Awaiting signup
                        </span>
                      ) : (
                        <span className="rounded-pill bg-success-50 px-2 py-0.5 text-xs font-semibold text-success-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">₹{t.monthlyFee}</td>
                    <td className="px-4 py-3">
                      {t.inviteUsed ? (
                        <span className="text-slate-400">Used</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => copyLink(t.inviteUrl)}
                          className="text-brand-600 underline"
                        >
                          Copy link
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleDeleteTenant(t)}
                        className="text-red-600 underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
};

export default TenantsPage;
