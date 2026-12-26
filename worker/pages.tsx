import type { ComponentType, ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import AnalyticsConsent from "@/components/AnalyticsConsent";
import Footer from "@/components/Footer";
import { resolveMetadata, type HeadMeta, type HeadInput } from "./metadata";

import HomePage, { metadata as homeMetadata } from "../app/page";
import PrivacyPage, { metadata as privacyMetadata } from "../app/privacy/page";
import TermsPage, { metadata as termsMetadata } from "../app/terms/page";
import HumanInTheLoopPage, { metadata as hitlMetadata } from "../app/human-in-the-loop/page";
import VerifyPage, { metadata as verifyMetadata } from "../app/verify/page";
import ToolsIndexPage, { metadata as toolsIndexMetadata } from "../app/tools/page";
import ToolPage, { generateMetadata as toolPageMetadata } from "../app/tools/[slug]/page";
import ConverterPage, { metadata as converterMetadata } from "../app/tools/converter/page";
import CronBuilderPage, { metadata as cronBuilderMetadata } from "../app/tools/cron-builder/page";
import DocsPage, { metadata as docsMetadata } from "../app/docs/page";
import DocsV2Page, { metadata as docsV2Metadata } from "../app/docs/v2/page";
import DocsDlqPage, { metadata as docsDlqMetadata } from "../app/docs/dlq/page";
import DocsCheckpointPage, { metadata as docsCheckpointMetadata } from "../app/docs/checkpoint/page";
import DocsConfessionsPage, { metadata as docsConfessionsMetadata } from "../app/docs/confessions/page";
import DocsKvPage, { metadata as docsKvMetadata } from "../app/docs/kv-store/page";
import DocsSchedulerPage, { metadata as docsSchedulerMetadata } from "../app/docs/scheduler/page";
import DocsAuditLogPage, { metadata as docsAuditLogMetadata } from "../app/docs/audit-log/page";
import DocsImageUploadPage, { metadata as docsImageUploadMetadata } from "../app/docs/image-upload/page";
import DocsLayout from "../app/docs/layout";
import HandoffForm from "@/components/handoff/HandoffForm";
import { viewHandoffForForm, type PublicHandoffForm } from "@/lib/handoff/service";
import LoginPage from "../app/login/page";
import LoginLayout, { metadata as loginLayoutMetadata } from "../app/login/layout";
import DashboardPage from "../app/dashboard/page";
import DashboardHandoffsPage from "../app/dashboard/handoffs/page";
import DashboardLayout, { metadata as dashboardLayoutMetadata } from "../app/dashboard/layout";
import ConfessionReviewPage from "../app/c/[id]/page";
import ConfessionReviewLayout, { generateMetadata as confessionReviewMetadata } from "../app/c/[id]/layout";
import { generateMetadata as handoffPageMetadata } from "../app/h/[id]/page";
import type { MetadataLike, MetadataFactory, PageProps, RouteParams, RouteSearchParams } from "./route-types";

/**
 * Page registry: every baseline Next page route (app/**⁄page.tsx) imported
 * UNMODIFIED, in the same precedence the Next app router resolves. Layouts
 * are composed exactly like Next (layout wraps page); metadata objects are
 * resolved per request through the shim resolver in worker/metadata.tsx.
 *
 * `island` marks the client hydration payload: "page" re-renders the whole
 * page tree client-side (all client-safe surfaces), "leaf:<key>" hydrates a
 * single client component whose props the worker render knows (server-data
 * pages that cannot run in a browser).
 */

type PageComponent = ComponentType<PageProps>;
type LayoutComponent = ComponentType<{ children: ReactNode }>;

export type PageEntry = {
  /** Next route pattern, e.g. "/tools/[slug]". */
  pattern: string;
  page: PageComponent;
  layout?: LayoutComponent;
  metadata?: MetadataLike | MetadataFactory;
  island?: "page" | `leaf:${string}`;
};

/** Next's full Metadata type is structurally richer than the resolver's
 * MetadataLike; every metadata export in this app emits the subset the
 * resolver handles, so the widening is safe at the registry boundary. */
function asMeta(value: unknown): MetadataLike {
  return value as MetadataLike;
}

/** Props captured by the /h/[id] leaf adapter for island hydration. */
export const leafProps = new Map<string, Record<string, unknown>>();

/**
 * /h/[id] page adapter: app/h/[id]/page.tsx is a server-data page whose
 * interactive subtree (HandoffForm) hydrates with the exact props the
 * server render used. This adapter runs the same service call and renders
 * the same markup, recording the props for the island payload; the page
 * module stays the contract source and the parity suite asserts both
 * render identically.
 */
const HandoffLeafPage = async ({ params, searchParams }: PageProps): Promise<React.ReactNode> => {
  const resolved = await Promise.all([
    (params ?? Promise.resolve({})) as Promise<RouteParams>,
    (searchParams ?? Promise.resolve({})) as Promise<RouteSearchParams>,
  ]);
  const id = resolved[0].id ?? "";
  const query = resolved[1];
  const token = typeof query.t === "string" ? query.t : "";
  let form: PublicHandoffForm | undefined;
  try {
    form = await viewHandoffForForm(token);
  } catch {
    form = undefined;
  }
  if (form !== undefined && form.handoffId === id) {
    // Do not reveal whether a valid token was paired with a different path ID.
    leafProps.set("/h/[id]", { handoffId: form.handoffId, token, title: form.title, fields: form.fields });
    return <main><HandoffForm handoffId={form.handoffId} token={token} title={form.title} fields={form.fields} /></main>;
  }
  return <main><p>This link is no longer available.</p></main>;
};

// Root layout chrome, applied to every page like app/layout.tsx.
export const ROOT_LAYOUT = AuthProvider;

export { AnalyticsConsent as RootAnalyticsConsent, Footer as RootFooter };

/** html class attr from the root layout (font variable classes + utilities). */
export const HTML_CLASS_NAME = "au-font-geist-sans au-font-geist-mono au-font-jetbrains-mono h-full antialiased";
/** body class attr from the root layout. */
export const BODY_CLASS_NAME = "min-h-full flex flex-col bg-space-black text-on-surface";

export const PAGE_ENTRIES: PageEntry[] = [
  { pattern: "/", page: HomePage as PageComponent, metadata: asMeta(homeMetadata), island: "page" },
  { pattern: "/privacy", page: PrivacyPage as PageComponent, metadata: asMeta(privacyMetadata), island: "page" },
  { pattern: "/terms", page: TermsPage as PageComponent, metadata: asMeta(termsMetadata), island: "page" },
  { pattern: "/human-in-the-loop", page: HumanInTheLoopPage as PageComponent, metadata: asMeta(hitlMetadata), island: "page" },
  { pattern: "/verify", page: VerifyPage as PageComponent, metadata: asMeta(verifyMetadata), island: "page" },
  { pattern: "/tools", page: ToolsIndexPage as PageComponent, metadata: asMeta(toolsIndexMetadata), island: "page" },
  { pattern: "/tools/[slug]", page: ToolPage as PageComponent, metadata: asMeta(toolPageMetadata), island: "page" },
  { pattern: "/tools/converter", page: ConverterPage as PageComponent, metadata: asMeta(converterMetadata), island: "page" },
  { pattern: "/tools/cron-builder", page: CronBuilderPage as PageComponent, metadata: asMeta(cronBuilderMetadata), island: "page" },
  { pattern: "/docs", page: DocsPage as PageComponent, metadata: asMeta(docsMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/v2", page: DocsV2Page as PageComponent, metadata: asMeta(docsV2Metadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/dlq", page: DocsDlqPage as PageComponent, metadata: asMeta(docsDlqMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/checkpoint", page: DocsCheckpointPage as PageComponent, metadata: asMeta(docsCheckpointMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/confessions", page: DocsConfessionsPage as PageComponent, metadata: asMeta(docsConfessionsMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/kv-store", page: DocsKvPage as PageComponent, metadata: asMeta(docsKvMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/scheduler", page: DocsSchedulerPage as PageComponent, metadata: asMeta(docsSchedulerMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/audit-log", page: DocsAuditLogPage as PageComponent, metadata: asMeta(docsAuditLogMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/docs/image-upload", page: DocsImageUploadPage as PageComponent, metadata: asMeta(docsImageUploadMetadata), layout: DocsLayout, island: "page" },
  { pattern: "/login", page: LoginPage as PageComponent, metadata: asMeta(loginLayoutMetadata), layout: LoginLayout, island: "page" },
  { pattern: "/dashboard", page: DashboardPage as PageComponent, metadata: asMeta(dashboardLayoutMetadata), layout: DashboardLayout, island: "page" },
  { pattern: "/dashboard/handoffs", page: DashboardHandoffsPage as PageComponent, metadata: asMeta(dashboardLayoutMetadata), layout: DashboardLayout, island: "page" },
  { pattern: "/c/[id]", page: ConfessionReviewPage as PageComponent, metadata: asMeta(confessionReviewMetadata), layout: ConfessionReviewLayout, island: "page" },
  { pattern: "/h/[id]", page: HandoffLeafPage as unknown as PageComponent, metadata: asMeta(handoffPageMetadata), island: "leaf:handoff-form" },
];

export type ResolvedPage = {
  entry: PageEntry;
  params: RouteParams;
};

export function matchPage(pathname: string): ResolvedPage | undefined {
  // Next ranks static segments above dynamic ones (/tools/converter beats
  // /tools/[slug]) regardless of registration order.
  const entries = [...PAGE_ENTRIES].sort((a, b) => pageSpecificity(b.pattern) - pageSpecificity(a.pattern));
  for (const entry of entries) {
    const params = matchNextPattern(entry.pattern, pathname);
    if (params) return { entry, params };
  }
  return undefined;
}

/** Higher = more specific: static segments (2) above dynamic (1) above
 * catch-alls (0). */
function pageSpecificity(pattern: string): number {
  const segments = pattern.split("/").filter(Boolean);
  let score = 0;
  for (const segment of segments) {
    if (/^\[\[\.\.\.|^\[\.\.\./.test(segment)) score += 0;
    else if (segment.startsWith("[")) score += 1;
    else score += 2;
  }
  return score;
}

/**
 * Next-style pattern matcher for the static route table: static segments
 * exact, [param] one segment, [[...param]] zero or more segments (only as
 * the last segment). First registered match wins; PAGE_ENTRIES is ordered
 * static-first so /tools/converter beats /tools/[slug].
 */
export function matchNextPattern(pattern: string, pathname: string): RouteParams | undefined {
  const patternSegments = pattern.split("/").filter(Boolean);
  const pathSegments = pathname.split("/").filter(Boolean);
  const params: RouteParams = {};
  let i = 0;
  for (let p = 0; p < patternSegments.length; p++) {
    const segment = patternSegments[p];
    const optionalCatchAll = /^\[\[\.\.\.(.+)\]\]$/.exec(segment);
    if (optionalCatchAll) {
      const rest = pathSegments.slice(i);
      if (rest.length > 0) params[optionalCatchAll[1]] = rest.map(decodeURIComponent).join("/");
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

/** Resolve metadata for a page entry with its props. */
export async function pageMetadata(entry: PageEntry, params: RouteParams, searchParams: RouteSearchParams): Promise<MetadataLike | undefined> {
  const props: PageProps = { params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) };
  return resolveMetadata(entry.metadata, props);
}

export function headInputFrom(meta: MetadataLike | undefined, pathname: string, isNotFound: boolean): HeadInput {
  return { metadata: meta, pathname, isNotFound };
}

export type { HeadMeta, PageProps };
