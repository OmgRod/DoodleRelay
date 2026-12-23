/**
 * @base44/vite-plugin shim - local development replacement.
 *
 * The real plugin wires up Base44's builder hooks (HMR, navigation, analytics,
 * visual edit agent) and serves the `base44:document` virtual module. Locally we
 * only need the virtual module so `__root.jsx` can render `<Base44Scripts />`;
 * everything else is a no-op.
 */

import base44Document from "./document.js";

export default function base44(options = {}) {
  const docModule = typeof base44Document === "object" && base44Document.Base44Scripts
    ? `export function Base44Scripts() { return null; }`
    : "export function Base44Scripts() { return null; }";

  return {
    name: "base44-shim",
    enforce: "pre",
    resolveId(id) {
      if (id === "base44:document") return id;
      return null;
    },
    load(id) {
      if (id === "base44:document") return docModule;
      return null;
    },
    configureServer() {
      // No-op: no builder hooks needed locally.
    },
    buildStart() {
      // No-op.
    },
  };
}

export { base44Document };