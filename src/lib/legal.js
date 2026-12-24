// Exact UTC timestamp of the last change to each policy.
// Update the matching timestamp whenever the text in PolicyContent.jsx changes.
export const TERMS_VERSION = "2026-12-23T22:05:23.000Z";
export const PRIVACY_VERSION = "2026-12-24T17:30:29.000Z";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatPolicyTimestamp(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ""));
  if (!match) return "Unknown";
  const [, year, month, day, hour, minute] = match;
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}, ${hour}:${minute} UTC`;
}

function toTime(value) {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Check which policy versions a user accepted and whether both are current. */
export function legalStatus(user) {
  if (!user) {
    return {
      needsAcceptance: false,
      acceptedCurrent: false,
      termsCurrent: false,
      privacyCurrent: false,
      termsAcceptedVersion: null,
      privacyAcceptedVersion: null,
      currentTermsVersion: TERMS_VERSION,
      currentPrivacyVersion: PRIVACY_VERSION,
    };
  }
  const termsCurrent = toTime(user.termsAcceptedVersion) >= toTime(TERMS_VERSION);
  const privacyCurrent = toTime(user.privacyAcceptedVersion) >= toTime(PRIVACY_VERSION);
  return {
    needsAcceptance: !(termsCurrent && privacyCurrent),
    acceptedCurrent: termsCurrent && privacyCurrent,
    termsCurrent,
    privacyCurrent,
    termsAcceptedVersion: user.termsAcceptedVersion || null,
    privacyAcceptedVersion: user.privacyAcceptedVersion || null,
    currentTermsVersion: TERMS_VERSION,
    currentPrivacyVersion: PRIVACY_VERSION,
  };
}

export function needsLegalAcceptance(user) {
  return legalStatus(user).needsAcceptance;
}
