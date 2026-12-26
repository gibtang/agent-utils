import OGImageDefault, { alt as OG_ALT, size as OG_SIZE, contentType as OG_CONTENT_TYPE } from "../app/opengraph-image";

/**
 * /opengraph-image — mounted from app/opengraph-image.tsx UNMODIFIED. Next's
 * metadata image route contract: GET renders the PNG; HEAD mirrors GET
 * without a body. The prod cache-control comes from Next's metadata route
 * handling (public, max-age=0, must-revalidate).
 */
async function renderOgImage(headOnly: boolean): Promise<Response> {
  const response = await OGImageDefault();
  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  if (headOnly) return new Response(null, { status: 200, headers });
  return new Response(response.body, { status: response.status, headers });
}

export async function handleOgImage(method: string): Promise<Response> {
  return renderOgImage(method === "HEAD");
}

// Re-exported for parity tests that assert the alt/size contract.
export const ogAlt: string = OG_ALT;
export const ogSize = OG_SIZE;
export const ogContentType: string = OG_CONTENT_TYPE;
