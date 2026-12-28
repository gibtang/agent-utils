/**
 * Builds the Hono Worker that replaces OpenNext for agent-utils:
 *   1. esbuild bundles worker/hono.ts into .hono-dist/worker.mjs with the
 *      next/* shims aliased in (the Next app source stays untouched), the
 *      @vercel/og edge build adapted for workerd (inline wasm modules,
 *      bundled fallback font), and NEXT_PUBLIC_* inlined at build time
 *      exactly like the Next/OpenNext build did.
 *   2. Vite bundles the island hydration entry into
 *      .hono-dist/assets/hono/main.js (same NEXT_PUBLIC_* defines).
 *   3. Static assets (public/ files: llms.txt, openapi.json, embed/, fonts/)
 *      and the app stylesheet (served at /globals.css) are staged into
 *      .hono-dist/assets.
 * Output is consumed by wrangler.jsonc (`wrangler deploy`).
 */
import { existsSync, mkdirSync, rmSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** @type {import("esbuild").Plugin[]} */

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(webDir, ".hono-dist");
const assetsDir = path.join(distDir, "assets");

const workerAliases = {
  // AWS SDK v3 defaults to its node http handler; workerd has no node http,
  // so route the clients through the fetch-based handler (the official
  // Cloudflare Workers recipe).
  "@smithy/node-http-handler": path.join(webDir, "node_modules/@smithy/fetch-http-handler/dist-cjs/index.js"),
  "next/server": path.join(webDir, "worker/next-shims/server.ts"),
  "next/headers": path.join(webDir, "worker/next-shims/headers.ts"),
  "next/link": path.join(webDir, "worker/next-shims/link.tsx"),
  "next/image": path.join(webDir, "worker/next-shims/image.tsx"),
  "next/navigation": path.join(webDir, "worker/next-shims/navigation.ts"),
  "next/font/google": path.join(webDir, "worker/next-shims/font.ts"),
  "next/og": path.join(webDir, "worker/next-shims/og-worker.ts"),
  "next/cache": path.join(webDir, "worker/next-shims/server.ts"),
  "server-only": path.join(webDir, "worker/next-shims/server-only.ts"),
};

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

const define = { "process.env.NODE_ENV": '"production"' };
for (const key of NEXT_PUBLIC_KEYS) {
  define[`process.env.${key}`] = JSON.stringify(process.env[key] ?? "");
}

/** Next's compiled @vercel/og edge build imports its two wasm blobs with the
 * wrangler-style `?module` suffix. The plugin rewrites those imports to real
 * `.wasm` module imports and marks them external — wrangler's own bundling
 * compiles them into native wasm module imports for workerd (synchronous
 * WebAssembly.Module construction is disallowed at runtime). */
const ogWasmModulePlugin = {
  name: "og-wasm-module",
  setup(build) {
    build.onResolve({ filter: /\.wasm$/ }, (args) => ({
      path: args.resolveDir ? path.resolve(args.resolveDir, args.path) : args.path,
      external: true,
    }));
  },
};

/** Rewrites the `?module` suffix off the edge build's wasm imports (esbuild
 * strips queries before callbacks see them; a plain .wasm import plus the
 * external rule above leaves a native wasm import for wrangler to compile). */
const ogWasmQueryPlugin = {
  name: "og-wasm-query",
  setup(build) {
    build.onLoad({ filter: /index\.edge\.js$/ }, (args) => {
      let source = readText(args.path);
      const target = `var fallbackFont = fetch(\n  new URL("./Geist-Regular.ttf", import.meta.url)\n).then((res) => res.arrayBuffer());`;
      if (!source.includes(target)) {
        throw new Error("vercel og fallback font snippet drifted; update ogFallbackFontPlugin");
      }
      source = source.replace(target, `var fallbackFont = import("./Geist-Regular.ttf").then((m) => m.default);`);
      source = source.replace(/\.wasm\?module/g, ".wasm");
      return { contents: source, loader: "js" };
    });
  },
};

/** Same adaptation for the edge build's Geist fallback font (OpenNext patches
 * this fetch into an import because workerd fetch cannot resolve bundled
 * asset-relative URLs). */
const ogFallbackFontPlugin = {
  name: "og-fallback-font",
  setup(build) {
    build.onLoad({ filter: /\.ttf$/ }, (args) => {
      const base64 = fileBase64(args.path);
      return {
        contents: `export default Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0)).buffer;`,
        loader: "js",
      };
    });
  },
};

function fileBase64(filePath) {
  return readFileSync(filePath).toString("base64");
}

function readText(filePath) {
  return readFileSync(filePath, "utf8");
}

rmSync(path.join(distDir, "worker.mjs"), { force: true });
mkdirSync(assetsDir, { recursive: true });

const workerResult = await build({
  // The mongodb driver (bundled CJS via mongoose) dynamically requires node
  // builtins; the banner routes those through workerd's nodejs_compat
  // require (node builtins only) instead of esbuild's throwing shim.
  banner: {
    js: [
      'import { createRequire } from "node:module";',
      `import { fsShim, httpShim, httpsShim, http2Shim, dnsShim, childProcessShim, osShim } from ${JSON.stringify(path.join(webDir, "worker/shims/node-stubs.ts"))};`,
      'const nodeRequire = createRequire("/worker.mjs");',
      `const stubbedBuiltins = {};`,
      `for (const [id, mod] of Object.entries({ fs: fsShim, "fs/promises": fsShim.promises, "node:fs": fsShim, "node:fs/promises": fsShim.promises, http: httpShim, https: httpsShim, http2: http2Shim, "node:http": httpShim, "node:https": httpsShim, "node:http2": http2Shim, dns: dnsShim, "node:dns": dnsShim, os: osShim, "node:os": osShim, child_process: childProcessShim, "node:child_process": childProcessShim })) stubbedBuiltins[id] = mod;`,
      'const require = (id) => (id in stubbedBuiltins ? stubbedBuiltins[id] : nodeRequire(id));',
    ].join("\n"),
  },
  entryPoints: [path.join(webDir, "worker/hono.ts")],
  outfile: path.join(distDir, "worker.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "react",
  alias: workerAliases,
  define,
  external: ["*.wasm"],
  logLevel: "warning",
  legalComments: "none",
  plugins: [ogWasmModulePlugin, ogWasmQueryPlugin, ogFallbackFontPlugin],
});
if (workerResult.errors.length > 0) {
  console.error("worker bundle failed");
  process.exit(1);
}

// Islands bundle (client hydration entry + shared chunks).
const viteBin = path.join(webDir, "node_modules", ".bin", "vite");
const viteResult = spawnSync(viteBin, ["build", "--config", path.join(webDir, "vite.islands.config.ts")], {
  cwd: webDir,
  stdio: "inherit",
});
if (viteResult.status !== 0) {
  console.error("island bundle failed");
  process.exit(viteResult.status ?? 1);
}

// Stage the static asset tree: public/ keeps its production URLs (llms.txt,
// openapi*.json, embed/…), plus the app stylesheet served at /globals.css
// (the worker document links it) and the fonts manifest.
const publicDir = path.join(webDir, "public");
if (existsSync(publicDir)) {
  for (const entry of readdirSync(publicDir, { withFileTypes: true })) {
    const from = path.join(publicDir, entry.name);
    const to = path.join(assetsDir, entry.name);
    if (entry.isDirectory()) cpSync(from, to, { recursive: true });
    else cpSync(from, to);
  }
}
mkdirSync(path.join(assetsDir, "hono"), { recursive: true });
// app/globals.css must be COMPILED: the raw source starts with
// `@import "tailwindcss"`, which a browser resolves as a same-origin request
// (/tailwindcss → 404). The next build used to run PostCSS; since the Hono
// build replaced it, compile here or production ships an unstyled page.
const { default: postcss } = await import("postcss");
const { default: tailwindPostcss } = await import("@tailwindcss/postcss");
const globalsCssPath = path.join(webDir, "app", "globals.css");
const compiled = await postcss([tailwindPostcss()]).process(readFileSync(globalsCssPath, "utf8"), { from: globalsCssPath });
for (const warning of compiled.warnings()) console.warn(`globals.css: ${warning}`);
writeFileSync(path.join(assetsDir, "globals.css"), compiled.css);
// app/favicon.ico is a Next metadata file served at /favicon.ico.
cpSync(path.join(webDir, "app", "favicon.ico"), path.join(assetsDir, "favicon.ico"));

for (const file of ["worker.mjs", path.join("assets/hono/main.js"), path.join("assets/globals.css"), path.join("assets/favicon.ico")]) {
  const full = path.join(distDir, file);
  if (!existsSync(full)) {
    console.error(`missing build output: ${file}`);
    process.exit(1);
  }
  console.log(`built ${file}`);
}
console.log("hono worker build complete: .hono-dist");
