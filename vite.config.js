import { createRequire } from "node:module";
import { resolve } from "node:path";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const require = createRequire(import.meta.url);
const { dependencies = {} } = require("./package.json");

// Runtime dependencies prebundled for browser + server so a package first imported
// mid-session can't make the server render load a second React.
const NOT_PREBUNDLED = new Set([
  "react",
  "react-dom",
  "@prisma/client",
  "@tanstack/react-start",
  "@tanstack/react-router",
  "@tanstack/react-router-ssr-query",
  "tailwindcss-animate",
]);
const PREBUNDLE = Object.keys(dependencies).filter((name) => !NOT_PREBUNDLED.has(name));

const BROWSER_PREBUNDLE = [
  "@tanstack/react-router",
  "@tanstack/react-router/ssr/client",
  "@tanstack/router-core",
  "@tanstack/router-core/isServer",
  "@tanstack/router-core/ssr/client",
  "@tanstack/router-core/scroll-restoration-script",
  "@tanstack/history",
  "@tanstack/start-fn-stubs",
  "seroval",
  "seroval-plugins/web",
  "cookie-es",
];

export default defineConfig({
  optimizeDeps: {
    include: [...PREBUNDLE, ...BROWSER_PREBUNDLE],
    exclude: ["@prisma/client"],
  },
  resolve: {
    alias: {
      "@": resolve("./src"),
      "~": resolve("."),
    },
  },
  environments: {
    ssr: {
      optimizeDeps: {
        include: PREBUNDLE,
        exclude: ["@prisma/client"],
      },
      build: {
        sourcemap: true,
        rolldownOptions: { output: { sourcemapExcludeSources: true } },
      },
    },
  },
  plugins: [
    tanstackStart({ srcDirectory: "src" }),
    react(),
  ],
});
