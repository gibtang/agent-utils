import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Request scope for the Hono worker: the ambient values the Next runtime
 * normally provides implicitly — request headers/URL and `after()` callbacks.
 * Next route modules and lib code are reused unmodified; the shims
 * (next/server after(), next/headers) read from here.
 */
export type RequestContext = {
  headers: Headers;
  url: URL;
  /** Deferred callbacks from next/server `after()`; flushed post-response. */
  deferred: Array<Promise<unknown>>;
  defer(fn: () => unknown): void;
};

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function requestContext(): RequestContext {
  const ctx = storage.getStore();
  if (!ctx) {
    throw new Error("no request context: called outside the Hono request scope");
  }
  return ctx;
}

/** Best-effort context for renderers that legitimately run outside a request
 * (module init, direct component tests): undefined instead of throwing. */
export function requestContextOrNull(): RequestContext | undefined {
  return storage.getStore();
}

export function createRequestContext(headers: Headers, url: URL): RequestContext {
  const ctx: RequestContext = {
    headers,
    url,
    deferred: [],
    defer(fn) {
      ctx.deferred.push(Promise.resolve().then(fn as () => unknown).catch((err) => {
        console.error("[hono] after() callback failed:", err instanceof Error ? err.message : err);
      }));
    },
  };
  return ctx;
}
