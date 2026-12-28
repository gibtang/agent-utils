import { renderToReadableStream } from "react-dom/server.browser";
import type { ReactNode } from "react";
import type { MetadataFactory } from "./route-types";
import type { MetadataLike } from "./route-types";

/**
 * Server-side head/document rendering for the Hono worker. The resolver
 * reproduces Next's metadata output for exactly the shapes this app emits
 * (verified against goldens captured from a production `next build` of the
 * baseline: __tests__/hono/goldens). Page-level metadata shallow-merges over
 * the root layout defaults; the root segment's file-based opengraph-image is
 * appended only where Next emits it (see OG_FILE_IMAGE below).
 */

const METADATA_BASE = "https://www.agent-utils.com";
const OG_ROUTE_URL = `${METADATA_BASE}/opengraph-image`;
/** Next stamps the generated metadata file with a content-hash query; the
 * worker serves the same route so the constant keeps og:image byte-identical
 * with the baseline build. */
const OG_ROUTE_HASH_QUERY = "82855db058bcda61";
/** `?favicon.<hash>.ico` from the baseline build's app/favicon.ico. */
const FAVICON_HREF = "/favicon.ico?favicon.0x3dzn~oxb6tn.ico";

const ROOT_TITLE = "AgentUtils — API Utilities for AI Agents";
const ROOT_DESCRIPTION =
  "One API key. Production-ready dead letter queues, human-in-the-loop gates, and audit trails. No SDKs, just curl and go.";
const ROOT_KEYWORDS = ["ai agents", "dead letter queue", "human in the loop", "agent infrastructure", "api utilities"];
const ROOT_OG_TITLE = "AgentUtils — API Utilities for AI Agents";
const ROOT_OG_DESCRIPTION =
  "Production-ready dead letter queues, human-in-the-loop gates, and audit trails—all behind a single API key.";

/** File-based opengraph-image emitted for the ROOT segment (app/): pages at
 * the root segment (/) and pages whose metadata defines no openGraph at all
 * inherit it; nested pages that define openGraph replace it (goldens:
 * /docs, /tools, /verify emit no og:image despite no explicit images). */
export const OG_FILE_IMAGE = {
  url: `${OG_ROUTE_URL}?${OG_ROUTE_HASH_QUERY}`,
  width: 1200,
  height: 630,
  type: "image/png",
  alt: ROOT_TITLE,
};

export type HeadTags = Array<{ tag: string; attrs: Array<[string, string]>; text?: string }>;

function attr(name: string, value: string): string {
  return `${name}="${value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")}"`;
}

export function serializeTags(tags: HeadTags): string {
  return tags
    .map((t) => {
      if (t.tag === "title") return `<title>${t.text ?? ""}</title>`;
      const a = t.attrs.map(([k, v]) => attr(k, v)).join(" ");
      if (t.text !== undefined) return `<${t.tag} ${a}>${t.text}</${t.tag}>`;
      return `<${t.tag} ${a}/>`;
    })
    .join("");
}

function resolveUrl(value: string): string {
  if (/^https?:\/\//.test(value)) return value;
  const resolved = new URL(value, METADATA_BASE);
  // Next's URL resolution collapses the metadata root ("/" canonical/og:url
  // resolve to the bare origin — probed on the baseline build).
  if (resolved.pathname === "/" && resolved.search === "") return resolved.origin;
  return resolved.toString();
}

function robotsContent(meta: MetadataLike | undefined): { robots: string; googlebot: string | null } {
  const page = meta?.robots;
  if (page && (page.index === false || page.index === "noindex")) {
    return { robots: "noindex, nofollow", googlebot: null };
  }
  return { robots: "index, follow", googlebot: "index, follow, max-image-preview:large, max-snippet:-1" };
}

export type HeadInput = {
  metadata: MetadataLike | undefined;
  /** Resolved page title when metadata.title is absent falls back to root. */
  pathname: string;
  isNotFound?: boolean;
};

/** Build the <head> tag list exactly like the baseline's Next rendering. */
export function resolveHeadTags(input: HeadInput): HeadTags {
  const { metadata, pathname } = input;
  const isNotFound = input.isNotFound === true;

  const title = metadata?.title ?? ROOT_TITLE;
  const description = metadata?.description ?? ROOT_DESCRIPTION;
  const keywords = metadata?.keywords ?? ROOT_KEYWORDS;
  const keywordText = Array.isArray(keywords) ? keywords.join(",") : keywords;
  const { robots, googlebot } = robotsContent(metadata);

  const canonicalRaw = metadata?.alternates?.canonical ?? "/";
  const canonical = resolveUrl(canonicalRaw);

  // openGraph
  const og = metadata?.openGraph ?? undefined;
  // Next falls the og defaults back to the ROOT layout's own openGraph
  // values (not the resolved page title/description) when neither the page
  // nor the route metadata defines them (goldens: /login, /h/[id], 404).
  // Route metadata that defines openGraph (but not its description) falls
  // the og fields back to the route's title/description and then the ROOT
  // metadata ones; pages whose chain defines NO openGraph at all inherit the
  // root layout's openGraph wholesale (goldens: / vs /login, /c, /h, 404).
  const ogTitle = og?.title ?? (og ? (metadata?.title ?? ROOT_TITLE) : ROOT_OG_TITLE);
  const ogDescription = og?.description ?? (og ? (metadata?.description ?? ROOT_DESCRIPTION) : ROOT_OG_DESCRIPTION);
  const ogUrl = og?.url !== undefined ? resolveUrl(og.url) : null;
  const images = og?.images;
  // The root segment's file-based image: only root-segment pages (/) and
  // pages without any openGraph object inherit it (see OG_FILE_IMAGE).
  const ownSegmentRoot = pathname === "/";
  const useFileImage = og === undefined || (ownSegmentRoot && !images);
  const fileImage = useFileImage ? OG_FILE_IMAGE : null;

  // twitter
  const tw = metadata?.twitter;
  const twTitle = tw?.title ?? ROOT_TITLE;
  const twDescription = tw?.description ?? ROOT_OG_DESCRIPTION;
  const twImageFromOg = images?.[0];
  const twImage = twImageFromOg
    ? {
        url: resolveUrl(twImageFromOg.url),
        width: twImageFromOg.width,
        height: twImageFromOg.height,
      }
    : fileImage
      ? { url: fileImage.url, width: fileImage.width, height: fileImage.height, type: fileImage.type, alt: fileImage.alt }
      : null;

  const tags: HeadTags = [
    { tag: "meta", attrs: [["charSet", "utf-8"]] },
    { tag: "meta", attrs: [["name", "viewport"], ["content", "width=device-width, initial-scale=1"]] },
    { tag: "link", attrs: [["rel", "preload"], ["href", "/fonts/geist-latin.woff2"], ["as", "font"], ["crossorigin", ""], ["type", "font/woff2"]] },
    { tag: "link", attrs: [["rel", "preload"], ["href", "/fonts/geist-mono-latin.woff2"], ["as", "font"], ["crossorigin", ""], ["type", "font/woff2"]] },
    { tag: "link", attrs: [["rel", "preload"], ["href", "/fonts/jetbrains-mono-latin.woff2"], ["as", "font"], ["crossorigin", ""], ["type", "font/woff2"]] },
    { tag: "link", attrs: [["rel", "stylesheet"], ["href", "/globals.css"], ["data-precedence", "next"]] },
    { tag: "link", attrs: [["rel", "stylesheet"], ["href", "/fonts/fonts.css"]] },
  ];
  if (isNotFound) tags.push({ tag: "meta", attrs: [["name", "robots"], ["content", "noindex"]] });
  tags.push({ tag: "title", attrs: [], text: title });
  tags.push({ tag: "meta", attrs: [["name", "description"], ["content", description]] });
  tags.push({ tag: "meta", attrs: [["name", "keywords"], ["content", keywordText]] });
  tags.push({ tag: "meta", attrs: [["name", "robots"], ["content", robots]] });
  if (googlebot) tags.push({ tag: "meta", attrs: [["name", "googlebot"], ["content", googlebot]] });
  tags.push({ tag: "link", attrs: [["rel", "canonical"], ["href", canonical]] });

  tags.push({ tag: "meta", attrs: [["property", "og:title"], ["content", ogTitle]] });
  tags.push({ tag: "meta", attrs: [["property", "og:description"], ["content", ogDescription]] });
  if (ogUrl) tags.push({ tag: "meta", attrs: [["property", "og:url"], ["content", ogUrl]] });
  const siteName = og?.siteName ?? (og === undefined ? "AgentUtils" : undefined);
  const locale = og?.locale ?? (og === undefined ? "en_US" : undefined);
  if (siteName) tags.push({ tag: "meta", attrs: [["property", "og:site_name"], ["content", siteName]] });
  if (locale) tags.push({ tag: "meta", attrs: [["property", "og:locale"], ["content", locale]] });
  if (images) {
    for (const image of images) {
      tags.push({ tag: "meta", attrs: [["property", "og:image"], ["content", resolveUrl(image.url)]] });
      if (image.width) tags.push({ tag: "meta", attrs: [["property", "og:image:width"], ["content", String(image.width)]] });
      if (image.height) tags.push({ tag: "meta", attrs: [["property", "og:image:height"], ["content", String(image.height)]] });
    }
  } else if (fileImage) {
    tags.push({ tag: "meta", attrs: [["property", "og:image"], ["content", fileImage.url]] });
    tags.push({ tag: "meta", attrs: [["property", "og:image:type"], ["content", fileImage.type]] });
    tags.push({ tag: "meta", attrs: [["property", "og:image:width"], ["content", String(fileImage.width)]] });
    tags.push({ tag: "meta", attrs: [["property", "og:image:height"], ["content", String(fileImage.height)]] });
    tags.push({ tag: "meta", attrs: [["property", "og:image:alt"], ["content", fileImage.alt]] });
  }
  if (og === undefined) tags.push({ tag: "meta", attrs: [["property", "og:type"], ["content", "website"]] });
  else if (og.type) tags.push({ tag: "meta", attrs: [["property", "og:type"], ["content", og.type]] });

  tags.push({ tag: "meta", attrs: [["name", "twitter:card"], ["content", tw?.card ?? "summary_large_image"]] });
  tags.push({ tag: "meta", attrs: [["name", "twitter:title"], ["content", twTitle]] });
  tags.push({ tag: "meta", attrs: [["name", "twitter:description"], ["content", twDescription]] });
  if (twImage) {
    tags.push({ tag: "meta", attrs: [["name", "twitter:image"], ["content", twImage.url]] });
    if ("alt" in twImage && twImage.alt) tags.push({ tag: "meta", attrs: [["name", "twitter:image:alt"], ["content", twImage.alt]] });
    if ("type" in twImage && twImage.type) tags.push({ tag: "meta", attrs: [["name", "twitter:image:type"], ["content", twImage.type]] });
    if (twImage.width) tags.push({ tag: "meta", attrs: [["name", "twitter:image:width"], ["content", String(twImage.width)]] });
    if (twImage.height) tags.push({ tag: "meta", attrs: [["name", "twitter:image:height"], ["content", String(twImage.height)]] });
  }

  tags.push({ tag: "link", attrs: [["rel", "icon"], ["href", FAVICON_HREF], ["sizes", "256x256"], ["type", "image/x-icon"]] });
  return tags;
}

export type HeadMeta = { tags: HeadTags; title: string };

/** Metadata async resolution: supports both plain objects and factories. */
export async function resolveMetadata(meta: MetadataLike | MetadataFactory | undefined, props: unknown): Promise<MetadataLike | undefined> {
  if (meta === undefined) return undefined;
  if (typeof meta === "function") {
    return await (meta as (p: unknown) => MetadataLike | Promise<MetadataLike>)(props);
  }
  return meta;
}

/** Renders a React tree to markup with the hydration-aware Fizz renderer.
 * Fizz emits `<!-- -->` separators between adjacent text children so the
 * browser's DOM text nodes match the client tree exactly;
 * renderToStaticMarkup omits them, which made hydration fail on every page
 * (React error #418 — the server HTML was discarded, client effects never
 * ran, and the GA4 tag never loaded). */
async function renderBodyMarkup(bodyTree: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(<>{bodyTree}</>);
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    body += decoder.decode(value, { stream: true });
  }
  return body + decoder.decode();
}

/** Renders the full document (root layout chrome + page tree). Island
 * hydration scripts live in <head> (module scripts execute after parsing,
 * so document.body is ready) — the hydration root (document.body) must
 * contain exactly the server-rendered body children. */
export async function renderDocument(meta: HeadMeta, htmlClassName: string, bodyTree: ReactNode, bodyClassName: string, islandScripts: string[]): Promise<string> {
  const head = serializeTags(meta.tags) + islandScripts.join("");
  const body = await renderBodyMarkup(bodyTree);
  return `<!DOCTYPE html><html lang="en" class="${htmlClassName}"><head>${head}</head><body class="${bodyClassName}">${body}</body></html>`;
}

// react-dom/server import keeps the JSX runtime resolved for renderDocument's
// fragment; the expression below must not be tree-shaken.
void renderToReadableStream;
