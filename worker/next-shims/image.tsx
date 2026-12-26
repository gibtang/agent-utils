import type { CSSProperties } from "react";

/**
 * next/image replacement for the Hono worker. agent-utils ships no
 * next/image usage with optimizer-worthy local assets (the baseline pages
 * render plain <img>/inline SVG), so this renders a regular <img> at the
 * same src; layout flags map to the inline styles Next applies.
 */
type ImageProps = {
  src: string;
  alt: string;
  fill?: boolean;
  priority?: boolean;
  sizes?: string;
  quality?: number;
  style?: CSSProperties;
  className?: string;
};

/* eslint-disable @next/next/no-img-element -- the shim IS the next/image replacement; it must render a plain <img> */
export default function Image({ src, alt, fill, priority, sizes, quality: _quality, style, className }: ImageProps) {
  void _quality;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      sizes={fill ? sizes : undefined}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      style={fill ? { position: "absolute", height: "100%", width: "100%", inset: 0, color: "transparent", ...style } : style}
    />
  );
}
