import { requestContext, requestContextOrNull } from "../request-context";
import { parseCookieHeader } from "./server";

/**
 * next/headers replacement backed by the request scope. Read-only: no route
 * in this app mutates cookies server-side (auth state lives in a client-set
 * cookie and Authorization headers).
 */
export function headers(): Headers {
  return requestContext().headers;
}

export type RequestCookie = { name: string; value: string };

export function cookies(): {
  get(name: string): RequestCookie | undefined;
  getAll(): RequestCookie[];
} {
  const all = parseCookieHeader(requestContext().headers.get("cookie"));
  return {
    get(name: string) {
      return all.find((c) => c.name === name);
    },
    getAll() {
      return all;
    },
  };
}

// Referenced to keep the import surface honest; requestContextOrNull is the
// variant module-init-time code must use instead of throwing.
void requestContextOrNull;
