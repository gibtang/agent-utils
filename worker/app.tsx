// Must run before the app graph (react-dom/server.browser) initializes.
import "./messagechannel-polyfill";
import { Hono, type Context } from "hono";
import { dispatchApi, type ApiEntry } from "./api";
import { API_ENTRIES } from "./api-routes";
import { renderDocument, resolveHeadTags, type HeadMeta, type HeadTags } from "./metadata";
import { matchPage, pageMetadata, ROOT_LAYOUT, RootAnalyticsConsent, RootFooter, HTML_CLASS_NAME, BODY_CLASS_NAME, leafProps, type PageEntry, type PageProps } from "./pages";
import { robotsTxt, sitemapXml } from "./metadata-routes";
import { handleOgImage } from "./og-image";
import { NEXT_NOT_FOUND_DIGEST, isNextRedirectDigest, type RouteParams, type RouteSearchParams } from "./route-types";

function isNextNotFoundError(error: unknown): boolean {
  return error instanceof Error && (error as Error & { digest?: string }).digest === NEXT_NOT_FOUND_DIGEST;
}
import NotfoundPage from "../app/not-found";

interface AssetsBinding {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export type WorkerEnv = {
  [key: string]: string | undefined;
} & {
  /** Assets binding serving public/ (llms.txt, openapi.json, embed/…). */
  ASSETS?: AssetsBinding;
};

export type AppContext = Context<{ Bindings: WorkerEnv }>;

/**
 * Env vars read at runtime by lib/ code (secrets + plain vars). They are
 * copied into process.env per request so route modules, mongoose, the AWS
 * SDKs and lib/v2 keep reading them exactly like under Next/OpenNext.
 * NEXT_PUBLIC_* values are inlined at BUILD time by the esbuild `define`
 * step (they are client-visible constants, same as the Next build).
 */
const RUNTIME_ENV_KEYS = [
  "MONGODB_URI",
  "MONGODB_DATABASE_NAME",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_REGION",
  "B2_ACCOUNT_ID",
  "B2_APPLICATION_KEY",
  "B2_BUCKET_NAME",
  "B2_ENDPOINT",
  "B2_KEY_ID",
  "CRON_SECRET",
  "EMAIL_FROM",
  "FIREBASE_PROJECT_ID",
  "GA4_MP_API_SECRET",
  "GA_MEASUREMENT_ID",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "TELEGRAM_REGISTRATION_BOT_TOKEN",
  "TELEGRAM_REGISTRATION_CHAT_ID",
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_BASE_URL",
  "NEXT_PUBLIC_GA_MEASUREMENT_ID",
] as const;

const WWW_HOST = "www.agent-utils.com";
const APEX_HOST = "agent-utils.com";

// Paths the Next middleware matcher excludes (apex redirect + security
// headers never apply): /api/*, /_next/static, /_next/image, /favicon.ico.
const MIDDLEWARE_EXCLUDED = [/^\/api(\/|$)/, /^\/_next\/static/, /^\/_next\/image/, /^\/favicon\.ico$/];

function middlewareExcluded(pathname: string): boolean {
  return MIDDLEWARE_EXCLUDED.some((re) => re.test(pathname));
}

// Port of PR #52 (2026-12-24), enabled only in this review-gated Hono PR.
const PORT_SEO_AUDIT_2026_12_24 = true;

function withSecurityHeaders(response: Response): Response {
  if (!PORT_SEO_AUDIT_2026_12_24) return response;
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

function applyEnv(env: WorkerEnv | undefined): void {
  if (!env) return;
  for (const key of RUNTIME_ENV_KEYS) {
    const value = env[key];
    if (value !== undefined) process.env[key] = value;
  }
}

/** process.uptime under workerd: node's monotonic seconds are unavailable;
 * OpenNext's worker reports the same 0 the prod health endpoint returns. */
function ensureProcessUptime(): void {
  const proc = process as NodeJS.Process & { uptime?: () => number };
  if (typeof proc.uptime !== "function") {
    proc.uptime = () => 0;
  }
}

// next.config.ts redirects(): permanent (308), relative Location, evaluated
// after trailing-slash normalization and before the middleware (probed on
// the production worker: apex /signup 308s to /docs/v2, not to www).
const CONFIG_REDIRECTS: Array<{ source: string; destination: string }> = [
  { source: "/signup", destination: "/docs/v2" },
  { source: "/tools/notify", destination: "/tools/dlq" },
  { source: "/tools/audit", destination: "/tools/checkpoint" },
  { source: "/tools/file-host", destination: "/" },
  { source: "/tools/form", destination: "/" },
  { source: "/tools/kv", destination: "/" },
  { source: "/tools/otp", destination: "/" },
  { source: "/tools/rate-limit", destination: "/" },
  { source: "/tools/shield", destination: "/tools/dlq" },
  { source: "/tools/webhook", destination: "/tools/dlq" },
  { source: "/docs/notify", destination: "/docs/dlq" },
  { source: "/docs/audit", destination: "/docs/checkpoint" },
  { source: "/docs/file-host", destination: "/docs" },
  { source: "/docs/form", destination: "/docs" },
  { source: "/docs/kv", destination: "/docs" },
  { source: "/docs/otp", destination: "/docs" },
  { source: "/docs/rate-limit", destination: "/docs" },
  { source: "/docs/shield", destination: "/docs/dlq" },
  { source: "/docs/webhook", destination: "/docs/dlq" },
];

const AUTH_COOKIE = "__au_authed";

function redirect(location: string, status: number, headers = true): Response {
  const response = new Response(null, { status, headers: { location } });
  return headers ? withSecurityHeaders(response) : response;
}

/** GET/HEAD of a public/ file: served by the assets binding BEFORE the
 * middleware chain (matches the production worker, where public files skip
 * middleware entirely — probed: /llms.txt has no security headers and no
 * apex redirect). */
async function assetResponse(c: AppContext, env: WorkerEnv): Promise<Response | null> {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") return null;
  const assets = (c.env as WorkerEnv | undefined)?.ASSETS ?? env.ASSETS;
  if (!assets) return null;
  const url = new URL(c.req.url);
  if (url.pathname.length <= 1) return null;
  const asset = await assets.fetch(new Request(url.origin + url.pathname, { method: "GET" }));
  if (asset.status >= 400) return null;
  const headers = new Headers(asset.headers);
  const body = c.req.method === "HEAD" ? null : asset.body;
  return new Response(body, { status: asset.status, headers });
}

type IslandPayload = { pageId: string; props?: unknown };

/** HTML attribute values need entity escaping: a raw `"` (e.g. every quote
 * inside the props JSON) terminates the attribute, so the browser only ever
 * saw the first two characters of data-au-props, JSON.parse failed, and
 * every props-dependent island hydrated with empty params (tool pages,
 * /c/[id], /h/[id] wiped to not-found after load). */
function htmlAttrEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function islandScript(payload: IslandPayload): string {
  // pageId is a plain route string — JSON.stringify would wrap it in quotes
  // that then leak through the attribute and break the client's PAGES lookup
  // (hydration silently never started). Props stay valid JSON, escaped.
  return `<script type="module" src="/hono/main.js" data-au-island="${htmlAttrEscape(payload.pageId)}" data-au-props="${htmlAttrEscape(JSON.stringify(payload.props ?? null))}"></script>`;
}

/** Server render of one page route (page + layouts + root chrome), or null
 * when the route misses. Mirrors app/layout.tsx composition. */
async function renderPageResponse(
  entry: PageEntry | undefined,
  params: RouteParams,
  searchParams: RouteSearchParams,
  url: URL,
  headOnly: boolean,
): Promise<Response> {
  const isNotFound = entry === undefined;
  const pageId = isNotFound ? "not-found" : `${entry.pattern}`;
  const metadata = isNotFound ? undefined : await pageMetadata(entry, params, searchParams);

  const tags: HeadTags = resolveHeadTags({ metadata, pathname: url.pathname, isNotFound });
  const headMeta: HeadMeta = { tags, title: metadata?.title ?? "AgentUtils — API Utilities for AI Agents" };

  // Pages render as ELEMENTS inside the document render: client components
  // (login, dashboard, /c/[id]) use hooks and must run inside the react-dom
  // renderer, not as bare function calls. Async server components (the
  // server-data pages) cannot use hooks and may be awaited directly — the
  // legacy static renderer cannot await them mid-render.
  let islandPayload: IslandPayload | undefined;
  let pageElement: React.ReactNode;
  if (isNotFound) {
    pageElement = <NotfoundPage />;
    islandPayload = { pageId, props: { params, searchParams } };
  } else {
    // Async server components (async function pages: server-data pages)
    // cannot use hooks; awaiting them outside the document renderer keeps
    // the page tree fully resolved before markup is produced (required by
    // the legacy static renderer and kept for parity). Sync components —
    // including hook-using client pages — render as elements inside the
    // renderer.
    if (entry.page.constructor.name === "AsyncFunction") {
      pageElement = (await (entry.page as (p: PageProps) => Promise<React.ReactNode>)({
        params: Promise.resolve(params),
        searchParams: Promise.resolve(searchParams),
      })) as React.ReactNode;
    } else {
      pageElement = <entry.page params={Promise.resolve(params)} searchParams={Promise.resolve(searchParams)} />;
    }
    islandPayload = entry.island === "leaf:handoff-form"
      ? { pageId, props: leafProps.get(pageId) }
      : { pageId, props: { params, searchParams } };
  }
  const content = entry?.layout ? <entry.layout>{pageElement}</entry.layout> : pageElement;
  const tree = (
    <>
      <ROOT_LAYOUT>{content}</ROOT_LAYOUT>
      <RootFooter />
      <RootAnalyticsConsent />
    </>
  );
  let html: string;
  try {
    html = await renderDocument(headMeta, HTML_CLASS_NAME, tree, BODY_CLASS_NAME, islandPayload ? [islandScript(islandPayload)] : []);
  } catch (error) {
    if (isNextNotFoundError(error)) {
      return renderNotFound(url, headOnly);
    }
    const redirectTarget = isNextRedirectDigest((error as Error & { digest?: string }).digest);
    if (redirectTarget) {
      return redirect(new URL(redirectTarget, url.origin).toString(), 307);
    }
    throw error;
  }
  const cacheControl = isNotFound
    ? "private, no-cache, no-store, max-age=0, must-revalidate"
    : "private, no-cache, no-store, max-age=0, must-revalidate";
  const response = new Response(headOnly ? null : html, {
    status: isNotFound ? 404 : 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": cacheControl },
  });
  return withSecurityHeaders(response);
}

function renderNotFound(url: URL, headOnly: boolean): Promise<Response> {
  return renderPageResponse(undefined, {}, {}, url, headOnly);
}

/** Node test requests have no ExecutionContext; after() flushes inline there. */
function executionCtxFor(c: AppContext): { waitUntil(promise: Promise<unknown>): void } {
  try {
    return c.executionCtx;
  } catch {
    return { waitUntil(promise: Promise<unknown>): void { void promise; } };
  }
}

async function renderMetadataRoute(pathname: string, method: string): Promise<Response | null> {
  const headOnly = method === "HEAD";
  if (pathname === "/robots.txt") {
    const body = headOnly ? null : robotsTxt();
    return withSecurityHeaders(new Response(body, { status: 200, headers: { "content-type": "text/plain", "cache-control": "public, max-age=0, must-revalidate" } }));
  }
  if (pathname === "/sitemap.xml") {
    const body = headOnly ? null : sitemapXml();
    return withSecurityHeaders(new Response(body, { status: 200, headers: { "content-type": "application/xml", "cache-control": "public, max-age=0, must-revalidate" } }));
  }
  if (pathname === "/opengraph-image" || pathname === "/opengraph-image.png") {
    return withSecurityHeaders(await handleOgImage(method));
  }
  return null;
}

export function createHonoApp(env: WorkerEnv, apiEntries: ApiEntry[] = API_ENTRIES): Hono<{ Bindings: WorkerEnv }> {
  ensureProcessUptime();

  const app = new Hono<{ Bindings: WorkerEnv }>();

  app.use("*", async (c, next) => {
    applyEnv(c.env as WorkerEnv | undefined);
    await next();
  });

  app.use("*", async (c, next) => {
    const url = new URL(c.req.url);
    const pathname = url.pathname;

    // Public files: assets binding first, no middleware (prod parity).
    const asset = await assetResponse(c, env);
    if (asset) return asset;

    // 1. Trailing-slash normalization like Next (trailingSlash: false): 308
    //    to the stripped path with a relative Location (probed on prod).
    if (pathname.length > 1 && pathname.endsWith("/")) {
      return redirect(url.origin + pathname.replace(/\/+$/, "") + url.search, 308);
    }

    // 2. next.config redirects (308, relative Location).
    const configRedirect = CONFIG_REDIRECTS.find((r) => r.source === pathname);
    if (configRedirect) return redirect(configRedirect.destination, 308);

    // 3. Middleware (parity with middleware.ts): apex → www 301 on every
    //    non-excluded path; dashboard/login auth-cookie gates; security
    //    headers on every response.
    const excluded = middlewareExcluded(pathname);
    const hostname = (c.req.header("host") ?? url.hostname).split(":")[0].toLowerCase();
    if (hostname === APEX_HOST && !excluded) {
      return redirect(`https://${WWW_HOST}${pathname}${url.search}`, 301);
    }

    let gated: Response | null = null;
    const authed = (c.req.header("cookie") ?? "").split(";").some((part) => part.trim().startsWith(`${AUTH_COOKIE}=`) && part.trim().length > AUTH_COOKIE.length + 1);
    if ((pathname === "/dashboard" || pathname.startsWith("/dashboard/")) && !authed) {
      gated = redirect("/login", 307);
    } else if ((pathname === "/login" || pathname === "/signup") && authed) {
      gated = redirect("/dashboard", 307);
    }
    if (gated) return gated;

    await next();
    if (!excluded) withSecurityHeaders(c.res);
    return c.res;
  });

  // Single dispatcher, in Next's precedence order: metadata-file routes,
  // API route modules, page routes, then the not-found boundary.
  app.all("*", async (c) => {
    const url = new URL(c.req.url);
    const method = c.req.method;

    const metadataResponse = await renderMetadataRoute(url.pathname, method);
    if (metadataResponse) return metadataResponse;

    const apiResponse = await dispatchApi(apiEntries, c.req.raw, url, executionCtxFor(c));
    if (apiResponse) return apiResponse;

    const isPageMethod = method === "GET" || method === "HEAD";
    if (!isPageMethod) {
      // API-shaped paths already 405'd inside dispatchApi; any other
      // non-GET/HEAD request is a 404.
      if (!middlewareExcluded(url.pathname)) {
        return renderNotFound(url, false);
      }
      return new Response(null, { status: 404 });
    }

    const searchParams: RouteSearchParams = {};
    url.searchParams.forEach((value, key) => {
      searchParams[key] = key in searchParams ? [searchParams[key] as string, value].flat() : value;
    });
    const match = matchPage(url.pathname);
    const params = match?.params ?? {};
    try {
      return await renderPageResponse(match?.entry, params, searchParams, url, method === "HEAD");
    } catch (error) {
      if (isNextNotFoundError(error)) return renderNotFound(url, method === "HEAD");
      const target = isNextRedirectDigest((error as Error & { digest?: string }).digest);
      if (target) return redirect(new URL(target, url.origin).toString(), 307);
      throw error;
    }
  });

  return app;
}

