import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import AccountSettings from "@/components/account/AccountSettings";
import { useAuth } from "@/lib/AuthContext";
import { deleteMyAccount } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/account/settings")({
  ssr: false,
  head: () => ({ meta: [{ title: "Account Settings — Doodle Relay" }] }),
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  const { logout } = useAuth();
  const deleteAccountFn = useServerFn(deleteMyAccount);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const deleteAccount = async () => {
    if (
      !window.confirm(
        "Delete your account? This removes your doodles, games, and profile, and can't be undone."
      )
    ) {
      return;
    }
    setDeletingAccount(true);
    const result = await deleteAccountFn({ data: {} }).catch(() => null);
    setDeletingAccount(false);
    if (result?.ok) {
      await logout();
      window.location.replace("/");
    } else {
      toast.error("Couldn't delete your account. Try again.");
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <AccountSettings />
      <div className="rounded-2xl border border-berry/50 bg-berry/10 p-5">
        <h3 className="font-semibold text-ink">Delete your account</h3>
        <p className="mt-1 text-sm text-ink/60">
          This permanently removes your profile, doodles, and game history and signs you out.
        </p>
        <button
          onClick={deleteAccount}
          disabled={deletingAccount}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-berry/50 bg-white px-4 py-2 text-xs font-semibold text-berry transition hover:bg-berry hover:text-white disabled:opacity-50"
        >
          {deletingAccount ? (
            "Deleting…"
          ) : (
            <>
              <Trash2 className="h-3.5 w-3.5" /> Delete my account
            </>
          )}
        </button>
      </div>
    </div>
  );
}
