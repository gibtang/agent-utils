/**
 * next/font/google replacement for the Hono worker bundle. The three fonts
 * the root layout uses are self-hosted at /fonts/*.woff2 (variable, latin
 * subset) with @font-face declarations in public/fonts/fonts.css, staged by
 * the hono build. Each factory returns the same shape the Next loader does:
 * `.variable` is a CLASS NAME here (Next generates a hashed class defining
 * the CSS variable) whose only job is defining the CSS variable Tailwind and
 * the page markup reference (--font-geist-sans, --font-geist-mono,
 * --font-jetbrains-mono).
 */
export interface FontShim {
  className: string;
  variable: string;
  style: { fontFamily: string };
}

const GEIST_VARIABLE_CLASS = "au-font-geist-sans";
const GEIST_MONO_VARIABLE_CLASS = "au-font-geist-mono";
const JETBRAINS_MONO_VARIABLE_CLASS = "au-font-jetbrains-mono";

type FontOptions = { variable?: string; subsets?: string[]; weight?: unknown; display?: unknown };

function makeFont(className: string, family: string) {
  return function font(options?: FontOptions): FontShim {
    void options;
    return { className, variable: className, style: { fontFamily: family } };
  };
}

export const Geist = makeFont(GEIST_VARIABLE_CLASS, "Geist");
export const Geist_Mono = makeFont(GEIST_MONO_VARIABLE_CLASS, "Geist Mono");
export const JetBrains_Mono = makeFont(JETBRAINS_MONO_VARIABLE_CLASS, "JetBrains Mono");
