import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getAllBilties, getDeletedNumbers, recreateDeletedBilty, type DeletedNumber } from "../api/biltyApi";
import { getAllUsers } from "../api/usersApi";
import {
  createRange,
  deleteRange,
  getRanges,
  updateRange,
} from "../api/numberRangesApi";
import { getApiErrorMessage } from "../utils/apiError";
import { useToast } from "../context/ToastContext";
import type { UserRecord } from "../types/user";
import type { NumberRange, NumberRangeScope } from "../types/numberRange";

const SuperadminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [biltiesCount, setBiltiesCount] = useState(0);
  const [ranges, setRanges] = useState<NumberRange[]>([]);
  const [deletedNumbers, setDeletedNumbers] = useState<DeletedNumber[]>([]);
  const [recreatingNo, setRecreatingNo] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [label, setLabel] = useState("");
  const [scope, setScope] = useState<NumberRangeScope>("master");
  const [userId, setUserId] = useState("");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [editingRangeId, setEditingRangeId] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);

    try {
      const [usersResponse, biltiesResponse, rangesResponse, deletedNumbersResponse] = await Promise.all([
        getAllUsers(),
        getAllBilties(),
        getRanges(),
        getDeletedNumbers(),
      ]);

      setUsers(usersResponse.data);
      setBiltiesCount(biltiesResponse.data.length);
      setRanges(rangesResponse.data);
      setDeletedNumbers(deletedNumbersResponse.data);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load superadmin dashboard"));
    } finally {
      setLoading(false);
    }
  };

  const handleRecreate = async (consignmentNo: number) => {
    if (!window.confirm(`Create a new bilty reusing deleted consignment no. ${consignmentNo}?`)) {
      return;
    }

    setRecreatingNo(consignmentNo);
    try {
      const response = await recreateDeletedBilty(consignmentNo);
      navigate(`/bilty/edit/${response.data.biltyId}`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to recreate this consignment number"));
    } finally {
      setRecreatingNo(null);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const stats = useMemo(
    () => ({
      activeRanges: ranges.filter((range) => range.isActive && !range.isExhausted).length,
      exhaustedRanges: ranges.filter((range) => range.isExhausted).length,
    }),
    [ranges]
  );

  const resetForm = () => {
    setLabel("");
    setScope("master");
    setUserId("");
    setRangeStart("");
    setRangeEnd("");
    setEditingRangeId(null);
    setShowForm(false);
  };

  const handleEdit = (range: NumberRange) => {
    setEditingRangeId(range._id);
    setLabel(range.label || "");
    setScope(range.scope);
    setUserId(
      range.userId && typeof range.userId !== "string" ? range.userId._id : range.userId || ""
    );
    setRangeStart(String(range.rangeStart));
    setRangeEnd(String(range.rangeEnd));
    setShowForm(true);
  };

  const handleDelete = async (range: NumberRange) => {
    const alreadyIssued = range.nextNumber !== range.rangeStart;
    const confirmMessage = alreadyIssued
      ? "This range has already issued numbers, but any bilties made with them are unaffected either way - delete it anyway?"
      : "Delete this number range?";

    if (!window.confirm(confirmMessage)) {
      return;
    }

    try {
      await deleteRange(range._id);
      showSuccess("Number range deleted.");
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to delete number range"));
    }
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const start = Number(rangeStart);
    const end = Number(rangeEnd);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1000 || end < start) {
      showError("Enter valid integer range values. Start must be at least 1000.");
      return;
    }

    if (scope === "personal" && !userId) {
      showError("Select a user for a personal range.");
      return;
    }

    setIsSaving(true);
    try {
      if (editingRangeId) {
        await updateRange(editingRangeId, {
          label: label.trim() || undefined,
          userId: scope === "personal" ? userId : undefined,
          rangeEnd: end,
        });
        showSuccess("Number range updated successfully.");
      } else {
        await createRange({
          label: label.trim() || undefined,
          scope,
          userId: scope === "personal" ? userId : undefined,
          rangeStart: start,
          rangeEnd: end,
        });
        showSuccess("Number range created successfully.");
      }
      resetForm();
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, editingRangeId ? "Failed to update number range" : "Failed to create number range"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeactivate = async (range: NumberRange) => {
    try {
      await updateRange(range._id, { isActive: false });
      showSuccess("Number range deactivated.");
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to deactivate number range"));
    }
  };

  const handleActivate = async (range: NumberRange) => {
    try {
      await updateRange(range._id, { isActive: true });
      showSuccess("Number range activated.");
      await loadDashboard();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to activate number range"));
    }
  };

  const getUserLabel = (range: NumberRange) => {
    if (!range.userId || typeof range.userId === "string") {
      return range.scope === "master" ? "All users" : "—";
    }
    return `${range.userId.name} (${range.userId.phone})`;
  };

  const renderStatusPill = (range: NumberRange) => (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${range.isExhausted ? "bg-slate-100 text-slate-600" : range.isActive ? "bg-success-100 text-success-700" : "bg-danger-100 text-danger-700"}`}>
      {range.isExhausted ? "Exhausted" : range.isActive ? "Active" : "Inactive"}
    </span>
  );

  const renderActions = (range: NumberRange) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => handleEdit(range)} className="rounded-full bg-accent-500 px-3 py-2 text-xs font-semibold text-white">
        Edit
      </button>
      {range.isActive ? (
        <button type="button" onClick={() => void handleDeactivate(range)} className="rounded-full bg-danger-600 px-3 py-2 text-xs font-semibold text-white">
          Deactivate
        </button>
      ) : (
        <button type="button" onClick={() => void handleActivate(range)} className="rounded-full bg-success-600 px-3 py-2 text-xs font-semibold text-white">
          Activate
        </button>
      )}
      <button type="button" onClick={() => void handleDelete(range)} className="rounded-full border border-danger-100 px-3 py-2 text-xs font-semibold text-danger-600">
        Delete
      </button>
    </div>
  );

  return (
    <div className="page-shell">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <section className="card p-6">
          <p className="inline-flex rounded-pill bg-accent-50 px-3 py-1 text-xs font-semibold text-accent-700">
            Super Admin Dashboard
          </p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Consignment number pools</h1>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">
                Configure globally unique master and user-specific consignment number ranges.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm((value) => !value)}
              className="rounded-2xl bg-accent-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-200 transition hover:bg-accent-700"
            >
              + New Range
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Total Users", users.length],
              ["Bilties Created", biltiesCount],
              ["Active Ranges", stats.activeRanges],
              ["Exhausted Ranges", stats.exhaustedRanges],
            ].map(([title, value]) => (
              <div key={title} className="rounded-card border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">{title}</p>
                <p className="mt-3 text-3xl font-bold text-slate-900">{value}</p>
              </div>
            ))}
          </div>
        </section>

        {showForm ? (
          <form onSubmit={handleCreate} className="card mt-8 p-6">
            <h2 className="text-2xl font-bold text-slate-900">
              {editingRangeId ? "Edit number range" : "Create number range"}
            </h2>
            {editingRangeId ? (
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Label and range end can be changed here. Scope and range start are locked for good —
                changing them could create duplicate consignment numbers for bilties already issued.
                Made a mistake in the start number or scope? Deactivate this range below, then create a
                new one with the correct values.
              </p>
            ) : null}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <input className="input" placeholder="Label (optional)" value={label} onChange={(event) => setLabel(event.target.value)} />
              <div>
                <select className="input" value={scope} disabled={Boolean(editingRangeId)} onChange={(event) => setScope(event.target.value as NumberRangeScope)}>
                  <option value="master">Master</option>
                  <option value="personal">Personal</option>
                </select>
                {editingRangeId ? (
                  <p className="mt-1.5 text-xs text-slate-400">Scope can't be changed after a range is created.</p>
                ) : null}
              </div>
              {scope === "personal" ? (
                <select className="input" value={userId} onChange={(event) => setUserId(event.target.value)} required>
                  <option value="">Select user</option>
                  {users.map((user) => (
                    <option key={user._id || user.id} value={user._id || user.id}>
                      {user.name} ({user.phone})
                    </option>
                  ))}
                </select>
              ) : null}
              <div>
                <input className="input" type="number" min="1000" placeholder="Range start" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} disabled={Boolean(editingRangeId)} required />
                {editingRangeId ? (
                  <p className="mt-1.5 text-xs text-slate-400">Range start is locked once created.</p>
                ) : null}
              </div>
              <div>
                <input className="input" type="number" min="1000" placeholder="Range end" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} required />
                {editingRangeId ? (
                  <p className="mt-1.5 text-xs text-slate-400">You can only extend the range end upward, not shrink it.</p>
                ) : null}
              </div>
            </div>
            <div className="mt-5 flex gap-3">
              <button type="submit" disabled={isSaving} className="rounded-2xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
                {isSaving ? "Saving..." : editingRangeId ? "Save Changes" : "Create Range"}
              </button>
              <button type="button" onClick={resetForm} className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700">
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        <section className="card mt-8 p-6">
          <h2 className="text-2xl font-bold text-slate-900">Number Ranges</h2>
          {loading ? <p className="mt-5 text-slate-500">Loading ranges...</p> : (
            <>
              {/* Desktop: a wide table reaches off-screen on a phone with no
                  visible affordance to scroll to the Action column, making
                  Edit/Delete effectively unreachable on mobile — hence the
                  separate stacked-card layout below for narrow screens. */}
              <div className="mt-5 hidden overflow-x-auto rounded-card border border-slate-200 lg:block">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      {['Label', 'Scope', 'Assigned User', 'Start–End', 'Next', 'Remaining', 'Status', 'Action'].map((heading) => <th key={heading} className="px-5 py-4 font-semibold">{heading}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {ranges.map((range) => (
                      <tr key={range._id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4 font-medium text-slate-900">{range.label || "—"}</td>
                        <td className="px-5 py-4 capitalize">{range.scope}</td>
                        <td className="px-5 py-4 text-slate-600">{getUserLabel(range)}</td>
                        <td className="px-5 py-4">{range.rangeStart}–{range.rangeEnd}</td>
                        <td className="px-5 py-4">{range.nextNumber}</td>
                        <td className="px-5 py-4">{range.remaining}</td>
                        <td className="px-5 py-4">{renderStatusPill(range)}</td>
                        <td className="px-5 py-4">{renderActions(range)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 space-y-4 lg:hidden">
                {ranges.map((range) => (
                  <div key={range._id} className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{range.label || "(no label)"}</p>
                        <p className="text-xs capitalize text-slate-500">{range.scope} · {getUserLabel(range)}</p>
                      </div>
                      {renderStatusPill(range)}
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-xl bg-slate-50 px-2 py-2">
                        <dt className="text-slate-400">Start–End</dt>
                        <dd className="mt-1 font-semibold text-slate-900">{range.rangeStart}–{range.rangeEnd}</dd>
                      </div>
                      <div className="rounded-xl bg-slate-50 px-2 py-2">
                        <dt className="text-slate-400">Next</dt>
                        <dd className="mt-1 font-semibold text-slate-900">{range.nextNumber}</dd>
                      </div>
                      <div className="rounded-xl bg-slate-50 px-2 py-2">
                        <dt className="text-slate-400">Remaining</dt>
                        <dd className="mt-1 font-semibold text-slate-900">{range.remaining}</dd>
                      </div>
                    </dl>
                    <div className="mt-3">{renderActions(range)}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="card mt-8 p-6">
          <h2 className="text-2xl font-bold text-slate-900">Deleted Numbers</h2>
          <p className="mt-2 text-sm text-slate-600">
            Consignment numbers freed by deleting a bilty. Only a superadmin can give one back out —
            everyone else's auto-generated bilties skip these.
          </p>
          {loading ? (
            <p className="mt-5 text-slate-500">Loading...</p>
          ) : deletedNumbers.length === 0 ? (
            <p className="mt-5 text-sm text-slate-500">No deleted consignment numbers right now.</p>
          ) : (
            <div className="mt-5 space-y-3">
              {deletedNumbers.map((entry) => (
                <div
                  key={entry.consignmentNo}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">Consignment No. {entry.consignmentNo}</p>
                    <p className="text-xs text-slate-500">
                      Was {entry.originalBiltyNumber} · deleted by {entry.deletedByName} on{" "}
                      {new Date(entry.deletedAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={recreatingNo === entry.consignmentNo}
                    onClick={() => void handleRecreate(entry.consignmentNo)}
                    className="rounded-full bg-accent-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {recreatingNo === entry.consignmentNo ? "Creating..." : "Create bilty with this number"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default SuperadminDashboardPage;
