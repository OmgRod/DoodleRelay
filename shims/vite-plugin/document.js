/**
 * Virtual module `base44:document` shim.
 *
 * The real module injects Base44's builder/analytics scripts. Locally,
 * `Base44Scripts` renders nothing - the app works without the platform's
 * preview bridge and analytics.
 */

export function Base44Scripts() {
  return null;
}

export default Base44Scripts;