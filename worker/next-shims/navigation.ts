// next/navigation surface used by the ported pages and client components.
// notFound() throws the same digest Next uses so the worker's error boundary
// can turn a miss into a real 404; client hooks return inert stubs during SSR
// and real values inside the hydrated island bundle.
export const NEXT_NOT_FOUND_DIGEST = "NEXT_NOT_FOUND";

export class NextNotFoundError extends Error {
  readonly digest = NEXT_NOT_FOUND_DIGEST;
  name = "NextNotFoundError";

  constructor() {
    super("NEXT_NOT_FOUND");
  }
}

export function notFound(): never {
  throw new NextNotFoundError();
}

type NextDigestedError = Error & { digest?: string };

export function isNextNotFoundError(error: unknown): boolean {
  return error instanceof NextNotFoundError
    || (error instanceof Error && (error as NextDigestedError).digest === NEXT_NOT_FOUND_DIGEST);
}

export const NEXT_REDIRECT_DIGEST_PREFIX = "NEXT_REDIRECT;";

// Server-side redirect() (app/tools/[slug] imports it for unknown slugs).
// Throws a digest-tagged error; the Hono layer converts it into a 307 with
// an absolute same-origin Location, exactly like Next's internal handling.
export function redirect(url: string, type: "replace" | "push" = "replace"): never {
  const error = new Error("NEXT_REDIRECT") as NextDigestedError;
  error.digest = `${NEXT_REDIRECT_DIGEST_PREFIX}${type};${url};`;
  throw error;
}

export function isNextRedirectError(error: unknown): error is Error & { digest: string } {
  return error instanceof Error
    && typeof (error as NextDigestedError).digest === "string"
    && ((error as NextDigestedError).digest ?? "").startsWith(NEXT_REDIRECT_DIGEST_PREFIX);
}

// Client hooks. During worker SSR they return inert stubs that keep the
// initial render identical to Next's; the island bundle overrides them with
// real implementations via the same module.
export function useRouter(): { push: (url: string) => void; replace: (url: string) => void; back: () => void; refresh: () => void; prefetch: () => void } {
  return { push() {}, replace() {}, back() {}, refresh() {}, prefetch() {} };
}

export function usePathname(): string {
  return typeof window === "undefined" ? "" : window.location.pathname;
}

export function useSearchParams(): URLSearchParams {
  return typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
}

export function useParams(): Record<string, string> {
  return {};
}

export function useSelectedLayoutSegments(): string[] {
  return [];
}
