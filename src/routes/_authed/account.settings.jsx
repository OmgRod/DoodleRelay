import { createFileRoute } from "@tanstack/react-router";
import AccountSettings from "@/components/account/AccountSettings";
import DeleteAccountCard from "@/components/account/DeleteAccountCard";

export const Route = createFileRoute("/_authed/account/settings")({
  ssr: false,
  head: () => ({ meta: [{ title: "Account Settings - Doodle Relay" }] }),
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  return (
    <div className="mt-6 space-y-6">
      <AccountSettings />
      <DeleteAccountCard />
    </div>
  );
}
