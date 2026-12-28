import type { Plugin } from "vite-plus";

// Same digit count on both sides, so existing source maps stay valid.
const BORDER: Readonly<Record<string, string>> = { 40: "80", 50: "80", 60: "80", 70: "90" };
const TEXT: Readonly<Record<string, string>> = { 65: "85", 70: "85", 75: "85" };
const MUTED_TEXT: Readonly<Record<string, string>> = {
  ...TEXT,
  40: "85",
  50: "85",
  55: "85",
  60: "85",
};

const FAINT_UTILITY =
  /((?:border(?:-[a-z]+)*-|(?<![\w-]))color:\s*color-mix\(in oklab, ?var\(--contrast-(border|foreground|muted-foreground)\) )(\d\d)(?=%, ?transparent\))/g;

/**
 * Lifts the faint `border-border/60` and `text-muted-foreground/70` style utilities, so components
 * keep upstream's classes. A value outside these tables, such as `/61`, opts out.
 */
export function readableContrastPlugin(): Plugin {
  return {
    name: "t3code:readable-contrast",
    // Runs after Tailwind's own `pre` plugins, on the CSS they generate.
    enforce: "pre",
    transform: {
      filter: { id: /\.css(?:$|\?)/ },
      handler(code) {
        const lifted = code.replace(
          FAINT_UTILITY,
          (rule, head: string, token: string, alpha: string) => {
            const table = token === "border" ? BORDER : token === "foreground" ? TEXT : MUTED_TEXT;
            const isBorder = head.startsWith("border");
            return (token === "border") === isBorder ? `${head}${table[alpha] ?? alpha}` : rule;
          },
        );
        return lifted === code ? undefined : { code: lifted, map: null };
      },
    },
  };
}
