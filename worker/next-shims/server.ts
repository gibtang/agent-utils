import { requestContextOrNull } from "../request-context";

/**
 * next/server replacement for the Hono worker bundle. The Next API route
 * modules are imported unmodified, so this shim must reproduce exactly the
 * surface they use: NextRequest (with nextUrl and cookies), NextResponse
 * (json/redirect), and after(). Contracts (status codes, JSON bodies,
 * redirects) come out of these helpers as plain Responses the Hono layer
 * returns untouched.
 */
export class NextRequest extends Request {
  #url: URL;
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    this.#url = new URL(this.url);
  }
  get nextUrl(): URL & { searchParams: URLSearchParams; pathname: string; clone(): URL } {
    return this.#url as URL & { clone(): URL };
  }
  /** Cookie read surface lib/server/analytics.ts (and middleware-style code)
   * uses on NextRequest. */
  get cookies(): {
    get(name: string): { name: string; value: string } | undefined;
    getAll(): Array<{ name: string; value: string }>;
  } {
    const all = parseCookieHeader(this.headers.get("cookie"));
    return {
      get(name: string) {
        return all.find((c) => c.name === name);
      },
      getAll() {
        return all;
      },
    };
  }
}

export function parseCookieHeader(header: string | null | undefined): Array<{ name: string; value: string }> {
  return (header ?? "")
    .split(";")
    .map((part) => {
      const eq = part.indexOf("=");
      return eq === -1 ? null : { name: part.slice(0, eq).trim(), value: part.slice(eq + 1).trim() };
    })
    .filter((c): c is { name: string; value: string } => c !== null && c.name !== "");
}

type ResponseInit = { status?: number; headers?: HeadersInit };

export class NextResponse extends Response {
  static json(body: unknown, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");
    return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
  }

  static redirect(url: string | URL, statusOrInit: number | ResponseInit = 307): Response {
    const status = typeof statusOrInit === "number" ? statusOrInit : (statusOrInit.status ?? 307);
    const headers = new Headers(typeof statusOrInit === "number" ? undefined : statusOrInit.headers);
    headers.set("location", String(url));
    return new Response(null, { status, headers });
  }
}

/** after(fn): run once the response has been sent. In the worker the
 * middleware flushes the queue via waitUntil; outside a request (Node
 * parity tests rendering the Next side) callbacks fire immediately. */
export function after(fn: () => unknown): void {
  const ctx = requestContextOrNull();
  if (ctx) {
    ctx.defer(fn);
  } else {
    void Promise.resolve().then(fn).catch(() => {});
  }
}

/** Static caches are not part of the worker (every route renders per
 * request), so these are no-ops. */
export function revalidatePath(): void {}
export function revalidateTag(): void {}
export const unstable_noStore = () => {};
