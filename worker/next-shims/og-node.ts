// next/og for Node test runs (vitest parity tests): Next's compiled NODE
// build of @vercel/og, loaded through createRequire so the bundler keeps it
// external and its fs-based wasm/font loading works as designed.
import { createRequire } from "node:module";
import type { ReactNode } from "react";

const req = createRequire(import.meta.url);

type ImageResponseOptions = {
  width?: number;
  height?: number;
  alt?: string;
  fonts?: Array<{ name: string; data: ArrayBuffer; weight?: number; style?: string }>;
};

const og = req("next/dist/compiled/@vercel/og/index.node.js") as {
  ImageResponse: new (element: ReactNode, options?: ImageResponseOptions) => Response;
};

export const ImageResponse: new (element: ReactNode, options?: ImageResponseOptions) => Response = og.ImageResponse;
