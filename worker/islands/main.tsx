import { hydrateRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import Footer from "@/components/Footer";
import AnalyticsConsent from "@/components/AnalyticsConsent";
import HandoffForm from "@/components/handoff/HandoffForm";

import HomePage from "../../app/page";
import PrivacyPage from "../../app/privacy/page";
import TermsPage from "../../app/terms/page";
import HumanInTheLoopPage from "../../app/human-in-the-loop/page";
import VerifyPage from "../../app/verify/page";
import ToolsIndexPage from "../../app/tools/page";
import { ToolPageContent } from "../../app/tools/[slug]/page";
import ConverterPage from "../../app/tools/converter/page";
import CronBuilderPage from "../../app/tools/cron-builder/page";
import DocsPage from "../../app/docs/page";
import DocsV2Page from "../../app/docs/v2/page";
import DocsDlqPage from "../../app/docs/dlq/page";
import DocsCheckpointPage from "../../app/docs/checkpoint/page";
import DocsConfessionsPage from "../../app/docs/confessions/page";
import DocsKvPage from "../../app/docs/kv-store/page";
import DocsSchedulerPage from "../../app/docs/scheduler/page";
import DocsAuditLogPage from "../../app/docs/audit-log/page";
import DocsImageUploadPage from "../../app/docs/image-upload/page";
import DocsLayout from "../../app/docs/layout";
import LoginPage from "../../app/login/page";
import LoginLayout from "../../app/login/layout";
import DashboardPage from "../../app/dashboard/page";
import DashboardHandoffsPage from "../../app/dashboard/handoffs/page";
import DashboardLayout from "../../app/dashboard/layout";
import ConfessionReviewPage from "../../app/c/[id]/page";
import ConfessionReviewLayout from "../../app/c/[id]/layout";
import NotfoundPage from "../../app/not-found";

/**
 * Island hydration for the Hono worker. The worker server-renders the same
 * trees (via the identical page modules) and ships one module script per
 * page carrying the page id + props; this bundle mirrors the root layout
 * chrome (AuthProvider / Footer / AnalyticsConsent) around the page subtree
 * and hydrates document.body.
 */

type PagePropsLike = { params?: Record<string, string>; searchParams?: Record<string, string | string[] | undefined> };

type HandoffFieldType = "text" | "email" | "password" | "textarea";
type HandoffFieldLike = { name: string; label: string; helpText?: string; type: HandoffFieldType; required: boolean; prefill?: string };

const LAYOUTS: Record<string, (children: ReactNode) => ReactNode> = {
  "/docs": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/v2": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/dlq": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/checkpoint": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/confessions": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/kv-store": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/scheduler": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/audit-log": (children) => <DocsLayout>{children}</DocsLayout>,
  "/docs/image-upload": (children) => <DocsLayout>{children}</DocsLayout>,
  "/login": (children) => <LoginLayout>{children}</LoginLayout>,
  "/dashboard": (children) => <DashboardLayout>{children}</DashboardLayout>,
  "/dashboard/handoffs": (children) => <DashboardLayout>{children}</DashboardLayout>,
  "/c/[id]": (children) => <ConfessionReviewLayout>{children}</ConfessionReviewLayout>,
};

const PAGES: Record<string, (props: PagePropsLike) => ReactNode> = {
  "/": () => <HomePage />,
  "/privacy": () => <PrivacyPage />,
  "/terms": () => <TermsPage />,
  "/human-in-the-loop": () => <HumanInTheLoopPage />,
  "/verify": () => <VerifyPage />,
  "/tools": () => <ToolsIndexPage />,
  "/tools/[slug]": (props) => (
    <ToolPageContent slug={(props.params as { slug?: string } | undefined)?.slug ?? ""} />
  ),
  "/tools/converter": () => <ConverterPage />,
  "/tools/cron-builder": () => <CronBuilderPage />,
  "/docs": () => <DocsPage />,
  "/docs/v2": () => <DocsV2Page />,
  "/docs/dlq": () => <DocsDlqPage />,
  "/docs/checkpoint": () => <DocsCheckpointPage />,
  "/docs/confessions": () => <DocsConfessionsPage />,
  "/docs/kv-store": () => <DocsKvPage />,
  "/docs/scheduler": () => <DocsSchedulerPage />,
  "/docs/audit-log": () => <DocsAuditLogPage />,
  "/docs/image-upload": () => <DocsImageUploadPage />,
  "/login": () => <LoginPage />,
  "/dashboard": () => <DashboardPage />,
  "/dashboard/handoffs": () => <DashboardHandoffsPage />,
  "/c/[id]": (props) => <ConfessionReviewPage params={Promise.resolve(props.params ?? {}) as never} />,
  // /h/[id] leaf island: the server-data page cannot re-run in a browser;
  // the worker passes the exact HandoffForm props it rendered with.
  "/h/[id]": (props) => {
    const leaf = props as { handoffId?: string; token?: string; title?: string | null; fields?: HandoffFieldLike[] };
    return (
      <main>
        <HandoffForm handoffId={leaf.handoffId ?? ""} token={leaf.token ?? ""} title={leaf.title ?? null} fields={leaf.fields ?? []} />
      </main>
    );
  },
  "not-found": () => <NotfoundPage />,
};

function buildTree(pageId: string, props: PagePropsLike): ReactNode {
  const builder = PAGES[pageId];
  if (!builder) return null;
  const page = builder(props);
  const layout = LAYOUTS[pageId];
  const subtree = layout ? layout(page) : page;
  return (
    <>
      <AuthProvider>{subtree}</AuthProvider>
      <Footer />
      <AnalyticsConsent />
    </>
  );
}

const script = document.querySelector<HTMLScriptElement>("script[data-au-island]");
if (script) {
  const pageId = script.dataset.auIsland ?? "";
  let props: PagePropsLike = {};
  try {
    props = (JSON.parse(script.dataset.auProps ?? "{}") as PagePropsLike) ?? {};
  } catch {
    props = {};
  }
  const tree = buildTree(pageId, props);
  if (tree) hydrateRoot(document.body, tree);
}
