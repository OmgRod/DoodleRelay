import { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { getAccessToken } from "@/lib/app-params";
import { formatPolicyTimestamp, legalStatus } from "@/lib/legal";
import { PrivacyPolicyContent, TermsPolicyContent } from "@/components/legal/PolicyContent";

export default function LegalUpdateModal() {
  const { user, refresh, logout, isLoadingAuth } = useAuth();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const status = legalStatus(user);
  const needsAcceptance = Boolean(user) && status.needsAcceptance;

  useEffect(() => {
    if (!needsAcceptance) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [needsAcceptance]);

  useEffect(() => {
    if (!needsAcceptance) {
      setChecked(false);
      setConfirmDelete(false);
      setError("");
    }
  }, [needsAcceptance]);

  if (isLoadingAuth || !needsAcceptance) return null;

  const acceptPolicies = async () => {
    if (!checked || saving || deleting) return;
    setSaving(true);
    setError("");
    try {
      const token = getAccessToken();
      const res = await fetch("/api/base44/auth/legal-accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't save your acceptance. Try again.");
      await refresh();
    } catch (err) {
      setError(err?.message || "Couldn't save your acceptance. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      const token = getAccessToken();
      const res = await fetch("/api/base44/auth/legal-decline", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Couldn't delete your account. Try again.");
      await logout();
      window.location.replace("/");
    } catch (err) {
      setDeleting(false);
      setConfirmDelete(false);
      setError(err?.message || "Couldn't delete your account. Try again.");
    }
  };

  const bothChanged = !status.termsCurrent && !status.privacyCurrent;
  const heading = bothChanged
    ? "Terms of Service and Privacy Policy updated"
    : !status.termsCurrent
      ? "Terms of Service updated"
      : "Privacy Policy updated";

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-ink/70 p-3 backdrop-blur-sm sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-2xl"
      >
        <div className="border-b border-ink/10 px-5 py-4 sm:px-7">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-berry/10 text-berry">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 id="legal-modal-title" className="font-display text-xl font-bold text-ink">
                {heading}
              </h2>
              <p className="mt-1 text-sm text-ink/65">
                We changed our policies. Review the current Terms of Service and Privacy Policy below and
                accept them to continue using Doodle Relay.
              </p>
              <p className="mt-1 text-xs text-ink/50">
                Current versions: Terms {formatPolicyTimestamp(status.currentTermsVersion)} · Privacy{" "}
                {formatPolicyTimestamp(status.currentPrivacyVersion)}
              </p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-background/60 px-5 py-5 sm:px-7">
          <div className="space-y-8 rounded-xl border border-ink/10 bg-white p-5 sm:p-6">
            <TermsPolicyContent />
            <hr className="border-ink/10" />
            <PrivacyPolicyContent />
          </div>
        </div>

        <div className="border-t border-ink/10 bg-white px-5 py-4 sm:px-7">
          {confirmDelete ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-berry/40 bg-berry/10 p-4">
                <h3 className="font-semibold text-ink">Delete your account?</h3>
                <p className="mt-1 text-sm text-ink/65">
                  If you do not accept the updated policies, declining deletes your account and its data.
                  This permanently removes your profile, doodles, unlocks and game history. This cannot be
                  undone.
                </p>
              </div>
              {error && <p className="text-sm font-medium text-berry">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-full border border-ink/15 bg-white px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-ink/5 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={deleteAccount}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-berry px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-berry/90 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {deleting ? "Deleting account…" : "Yes, delete my account"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => setChecked(event.target.checked)}
                  disabled={saving || deleting}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--berry,#ff488a)]"
                />
                <span>
                  I have read and agree to the current Terms of Service and Privacy Policy.
                </span>
              </label>
              {error && <p className="mt-2 text-sm font-medium text-berry">{error}</p>}
              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setConfirmDelete(true)}
                  className="rounded-full border border-berry/40 bg-white px-4 py-2 text-sm font-semibold text-berry transition hover:bg-berry/10 disabled:opacity-50"
                >
                  No, delete my account
                </button>
                <button
                  type="button"
                  disabled={!checked || saving || deleting}
                  onClick={acceptPolicies}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {saving ? "Saving…" : "Accept and continue"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
