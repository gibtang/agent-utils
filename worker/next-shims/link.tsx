import type { ComponentProps } from "react";

// Minimal next/link replacement for Hono SSR and island hydration. Every
// usage in the ported pages renders a plain same-origin anchor at the DOM
// level, so a bare <a> keeps the markup identical without the Next runtime.
// Client-only options (prefetch, replace, legacyBehavior) are accepted and
// ignored so page modules stay untouched.
type LinkProps = ComponentProps<"a"> & {
  replace?: boolean;
  prefetch?: boolean | null;
  legacyBehavior?: boolean;
};

export default function Link({ replace, prefetch, legacyBehavior, ...anchorProps }: LinkProps) {
  void replace;
  void prefetch;
  void legacyBehavior;
  return <a {...anchorProps} />;
}
