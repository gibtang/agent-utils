// next/og for the Hono worker bundle: Next's compiled @vercel/og EDGE build
// (workerd-compatible). The build script's esbuild plugins transform its two
// `*.wasm?module` imports into inline WebAssembly.Modules and its Geist
// fallback-font fetch into a bundled import — the same adaptations
// @opennextjs/cloudflare applies before deploying this file to workerd.
import { ImageResponse } from "../../node_modules/next/dist/compiled/@vercel/og/index.edge.js";

export { ImageResponse };
