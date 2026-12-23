// Owner/admin emails come from the server environment, never from source code.
// Set ADMIN_EMAILS in .env as a comma-separated list, for example:
//   ADMIN_EMAILS="you@example.com,other@example.com"
export function ownerEmails() {
  const raw = process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "";
  return String(raw)
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isOwnerEmail(email) {
  const target = String(email || "").trim().toLowerCase();
  return Boolean(target) && ownerEmails().includes(target);
}
