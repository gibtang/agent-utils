import { defineConfig } from "vite";
import path from "node:path";

/**
 * Islands bundle for the Hono worker: ONE entry (worker/islands/main.tsx)
 * that hydrates the body of any page the worker served, using the page id +
 * props the worker embedded in the document head. The shim aliases keep the
 * client-side tree identical to what the worker server-rendered.
 */
const webDir = path.resolve(__dirname);

const NEXT_PUBLIC_KEYS = [
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_BASE_URL",
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
  "NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID",
  "NEXT_PUBLIC_GA_MEASUREMENT_ID",
  "NEXT_PUBLIC_POSTHOG_KEY",
  "NEXT_PUBLIC_POSTHOG_HOST",
];

const define: Record<string, string> = {};
for (const key of NEXT_PUBLIC_KEYS) {
  define[`process.env.${key}`] = JSON.stringify(process.env[key] ?? "");
}

export default defineConfig({
  esbuild: { jsx: "automatic", jsxImportSource: "react" },
  define,
  resolve: {
    alias: [
      { find: /^@$/, replacement: webDir },
      { find: /^@\/(.*)$/, replacement: path.join(webDir, "$1") },
      { find: /^next\/link$/, replacement: path.join(webDir, "worker/next-shims/link.tsx") },
      { find: /^next\/image$/, replacement: path.join(webDir, "worker/next-shims/image.tsx") },
      { find: /^next\/navigation$/, replacement: path.join(webDir, "worker/next-shims/navigation.ts") },
      { find: /^server-only$/, replacement: path.join(webDir, "worker/next-shims/server-only.ts") },
    ],
  },
  build: {
    outDir: path.join(webDir, ".hono-dist/assets/hono"),
    emptyOutDir: true,
    assetsDir: "hono",
    target: "es2022",
    minify: "esbuild",
    rollupOptions: {
      input: { main: path.join(webDir, "worker/islands/main.tsx") },
      output: { entryFileNames: "main.js", chunkFileNames: "chunks/[hash].js" },
    },
  },
});
