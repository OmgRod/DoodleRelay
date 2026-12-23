export const PERMISSIONS = [
  {
    id: "admin_panel",
    label: "Admin panel",
    hint: "See every player, every game and the bot drawing usage.",
  },
  {
    id: "manage_players",
    label: "Manage players",
    hint: "Give other players permissions. Never your own.",
  },
  {
    id: "bot_ai",
    label: "AI bots",
    hint: "Let bots draw with AI, which spends AI credits.",
  },
];

export const PERMISSION_IDS = PERMISSIONS.map((permission) => permission.id);

export function isAdmin(user) {
  return user?.role === "admin";
}

/**
 * Owner emails are configured on the server with ADMIN_EMAILS.
 * The server sets `isOwner` on the user it sends to the browser.
 * Never match an email in browser code.
 */
export function isOwner(user) {
  return Boolean(user?.isOwner);
}

export function permissionList(user) {
  return Array.isArray(user?.permissions) ? user.permissions : [];
}

/** Admins and the app owner have everything; everyone else needs it granted. */
export function can(user, id) {
  return isAdmin(user) || isOwner(user) || permissionList(user).includes(id);
}
