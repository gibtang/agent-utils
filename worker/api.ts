
import type { Context } from "hono";
import { NextRequest } from "./next-shims/server";
import { createRequestContext, runWithRequestContext, type RequestContext } from "./request-context";
import type { WorkerEnv } from "./app";

/**
 * Adapter that mounts agent-utils' Next API route modules (imported
 * UNMODIFIED) onto the Hono worker. The handlers keep their exact
 * contracts — status codes, JSON/error shapes, auth and rate-limit
 * behavior — because the same module code runs; only the transport differs.
 * The request enters the worker's AsyncLocalStorage scope so the shims
 * (next/server after(), next/headers) resolve ambient request state.
 */

export type RouteModule = {
  GET?: unknown;
  POST?: unknown;
  PUT?: unknown;
  PATCH?: unknown;
  DELETE?: unknown;
  HEAD?: unknown;
  OPTIONS?: unknown;
};

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string | string[] | undefined>> }) => Promise<Response>;

function asHandler(value: unknown): Handler | null {
  return typeof value === "function" ? (value as Handler) : null;
}

/** Flush after() callbacks off the response path via waitUntil; without an
 * execution context (Node tests) the flush is awaited inline. */
export function scheduleFlush(c: Context<{ Bindings: WorkerEnv }>, ctx: RequestContext): void {
  const task = (async () => {
    for (const deferred of ctx.deferred) await deferred;
  })();
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    void task;
  }
}

export type ApiEntry = {
  pattern: string;
  module: RouteModule;
};

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
type Method = (typeof METHODS)[number];

/**
 * Next-style pattern matcher for API routes: static segments exact,
 * [param] one segment, [...param] rest as string[], [[...param]] rest as
 * string[] or undefined. Callers order entries static-first; this matcher
 * plus the specificity score below reproduces Next's precedence.
 */
export function matchApiPattern(pattern: string, pathname: string): Record<string, string | string[] | undefined> | undefined {
  const patternSegments = pattern.split("/").filter(Boolean);
  const pathSegments = pathname.split("/").filter(Boolean);
  const params: Record<string, string | string[] | undefined> = {};
  let i = 0;
  for (let p = 0; p < patternSegments.length; p++) {
    const segment = patternSegments[p];
    const optionalCatchAll = /^\[\[\.\.\.(.+)\]\]$/.exec(segment);
    if (optionalCatchAll) {
      const rest = pathSegments.slice(i).map(decodeURIComponent);
      params[optionalCatchAll[1]] = rest.length > 0 ? rest : undefined;
      return params;
    }
    const catchAll = /^\[\.\.\.(.+)\]$/.exec(segment);
    if (catchAll) {
      params[catchAll[1]] = pathSegments.slice(i).map(decodeURIComponent);
      return params;
    }
    const dynamic = /^\[(.+)\]$/.exec(segment);
    if (dynamic) {
      if (i >= pathSegments.length) return undefined;
      params[dynamic[1]] = decodeURIComponent(pathSegments[i]);
      i++;
      continue;
    }
    if (i >= pathSegments.length || pathSegments[i] !== segment) return undefined;
    i++;
  }
  return i === pathSegments.length ? params : undefined;
}

/** Higher score wins. Encodes Next's route precedence: concrete (static)
 * segments beat dynamic ones, non-catch-all beats catch-all, and among
 * equal shapes the longer (more specific) pattern wins. */
export function patternScore(pattern: string): { catchAll: number; static: number; dynamic: number; segments: number } {
  const segments = pattern.split("/").filter(Boolean);
  let catchAll = 0;
  let staticCount = 0;
  let dynamicCount = 0;
  for (const segment of segments) {
    if (/^\[\[\.\.\.|^\[\.\.\./.test(segment)) catchAll++;
    else if (/^\[/.test(segment)) dynamicCount++;
    else staticCount++;
  }
  return { catchAll, static: staticCount, dynamic: dynamicCount, segments: segments.length };
}

function betterMatch(a: { pattern: string }, b: { pattern: string }): boolean {
  const sa = patternScore(a.pattern);
  const sb = patternScore(b.pattern);
  if (sa.catchAll !== sb.catchAll) return sa.catchAll < sb.catchAll;
  if (sa.static !== sb.static) return sa.static > sb.static;
  if (sa.segments !== sb.segments) return sa.segments > sb.segments;
  return sa.dynamic < sb.dynamic;
}

function moduleMethods(module: RouteModule): Method[] {
  return METHODS.filter((method) => typeof module[method] === "function");
}

function hasGet(routeModule: RouteModule): boolean {
  return typeof routeModule.GET === "function" || typeof routeModule.HEAD === "function";
}

/** Dispatch one request against the API route table (Next precedence).
 * Returns null when no route matches, so the caller can fall through to
 * the page surface. */
export async function dispatchApi(
  entries: ApiEntry[],
  request: Request,
  url: URL,
  executionCtx: { waitUntil(promise: Promise<unknown>): void },
): Promise<Response | null> {
  const pathname = url.pathname;
  let matched: ApiEntry | undefined;
  let params: Record<string, string | string[] | undefined> | undefined;
  for (const entry of entries) {
    const entryParams = matchApiPattern(entry.pattern, pathname);
    if (entryParams && (!matched || betterMatch(entry, matched))) {
      matched = entry;
      params = entryParams;
    }
  }
  if (!matched) return null;

  const routeModule = matched.module;
  const method = request.method.toUpperCase() as Method;

  // Next auto-OPTIONS: 204 + Allow of the module's own methods.
  if (method === "OPTIONS" && typeof routeModule.OPTIONS !== "function") {
    const allow = [...moduleMethods(routeModule)].map((m) => (m === "GET" && hasGet(routeModule) ? "GET, HEAD" : m)).join(", ");
    return new Response(null, { status: 204, headers: { allow: allow ? `OPTIONS, ${allow}` : "OPTIONS" } });
  }

  // HEAD delegates to GET (Next auto-HEAD for route handlers).
  let handler = asHandler(routeModule[method]);
  if (!handler && method === "HEAD") handler = asHandler(routeModule.GET);
  if (!handler) {
    return new Response(null, {
      status: 405,
      headers: { allow: moduleMethods(routeModule).filter((m) => m !== "HEAD" || hasGet(routeModule)).join(", ") },
    });
  }

  const ctx = createRequestContext(request.headers, url);
  const response = await runWithRequestContext(ctx, () =>
    handler!(new NextRequest(request), { params: Promise.resolve(params ?? {}) }));
  const task = (async () => {
    for (const deferred of ctx.deferred) await deferred;
  })();
  try {
    executionCtx.waitUntil(task);
  } catch {
    void task;
  }
  return response;
}
