// @vitest-environment node
import { describe, expect, it } from "vitest";

import { TOKEN_FALLBACKS } from "../tokens";

const SURFACE_TOKENS = ["surface", "raised", "hover"] as const;
const TEXT_TOKENS = [
  "ink",
  "muted",
  "faint",
  "rise",
  "fall",
  "buy",
  "hold",
  "watch",
  "sell",
] as const;
const STANCE_TOKENS = ["buy", "hold", "watch", "sell"] as const;

// Load node:fs via a runtime specifier so tsc -b passes with tsconfig.app.json's
// browser-only types (["vite/client"]) and Vitest reads real CSS instead of its
// empty CSS stub.
interface DirEntry {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}
interface NodeFs {
  readFileSync(path: URL, encoding: "utf8"): string;
  existsSync(path: URL): boolean;
  readdirSync(path: URL, options: { withFileTypes: true }): DirEntry[];
}
const fsSpecifier = "node:fs";
const fs = (await import(/* @vite-ignore */ fsSpecifier)) as NodeFs;

const srcRootUrl = new URL("../../", import.meta.url);
const indexCssUrl = new URL("../../index.css", import.meta.url);
const primitivesUrl = new URL("../primitives.tsx", import.meta.url);
const indexCss = fs.readFileSync(indexCssUrl, "utf8");
const primitivesSource = fs.readFileSync(primitivesUrl, "utf8");

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".css", ".js", ".jsx"]);
const TOKEN_FILES = new Set([
  "index.css", "components/tokens.ts", "design-system/tokens.css",
  "design-system/typography.css",
]);
const EXCLUDED_FILES = new Set(["pages/Landing.tsx", "pages/__tests__/Landing.test.tsx"]);

function collectSignedInSources(dirUrl = srcRootUrl, prefix = ""): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirUrl, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (rel === "landing") continue;
      results.push(...collectSignedInSources(new URL(`${entry.name}/`, dirUrl), rel));
      continue;
    }
    if (!entry.isFile()) continue;
    if (entry.name.endsWith(".d.ts")) continue;
    const dot = entry.name.lastIndexOf(".");
    if (dot === -1 || !SOURCE_EXTENSIONS.has(entry.name.slice(dot))) continue;
    if (EXCLUDED_FILES.has(rel)) continue;
    results.push(rel);
  }
  return results;
}

// WCAG 2.x relative luminance and contrast ratio (unrounded 4.5:1 check).
function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-digit hex color, got ${hex}`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(linearize);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = luminance(hexA);
  const lumB = luminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendOver(fgHex: string, bgHex: string, alpha: number): string {
  const [fr, fg, fb] = parseHex(fgHex);
  const [br, bg, bb] = parseHex(bgHex);
  const mix = (f: number, b: number) =>
    Math.round(f * alpha + b * (1 - alpha))
      .toString(16)
      .padStart(2, "0");
  return `#${mix(fr, br)}${mix(fg, bg)}${mix(fb, bb)}`;
}

function readColorTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[match[1]] = match[2].toLowerCase();
  }
  return tokens;
}

function readFontToken(css: string, name: "sans" | "mono"): string | null {
  const match = css.match(new RegExp(`--font-${name}:\\s*([^;]+);`));
  return match ? match[1].trim() : null;
}

describe("index.css color tokens", () => {
  const colors = readColorTokens(indexCss);

  it("defines every required surface and text token", () => {
    for (const name of [...SURFACE_TOKENS, ...TEXT_TOKENS]) {
      expect(colors[name], `missing --color-${name}`).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("meets WCAG AA 4.5:1 for every text token on every surface token", () => {
    const failures: string[] = [];
    for (const surface of SURFACE_TOKENS) {
      for (const text of TEXT_TOKENS) {
        const ratio = contrastRatio(colors[text], colors[surface]);
        if (ratio < 4.5) {
          failures.push(
            `--color-${text} (${colors[text]}) on --color-${surface} (${colors[surface]}) = ${ratio.toFixed(2)}:1 (raw ${ratio.toFixed(4)})`,
          );
        }
      }
    }
    expect(failures, `Failing contrast pairs:\n${failures.join("\n")}`).toEqual([]);
  });

  it("keeps --color-faint visibly dimmer than --color-muted, and muted dimmer than ink", () => {
    const faintLum = luminance(colors.faint);
    const mutedLum = luminance(colors.muted);
    const inkLum = luminance(colors.ink);
    expect(faintLum).toBeLessThan(mutedLum);
    expect(mutedLum).toBeLessThan(inkLum);
    // Avoid collapsing faint and muted into nearly the same grey after raising faint.
    expect(contrastRatio(colors.faint, colors.muted)).toBeGreaterThanOrEqual(1.35);
    expect(contrastRatio(colors.muted, colors.ink)).toBeGreaterThanOrEqual(1.5);
  });

  it("keeps stance colors distinct and readable on 10% tinted badges over surface and raised", () => {
    const hexes = STANCE_TOKENS.map((name) => colors[name]);
    expect(new Set(hexes).size).toBe(STANCE_TOKENS.length);
    for (const stance of STANCE_TOKENS) {
      for (const surface of ["surface", "raised"] as const) {
        const tintedBg = blendOver(colors[stance], colors[surface], 0.1);
        const ratio = contrastRatio(colors[stance], tintedBg);
        expect(
          ratio,
          `${stance} (${colors[stance]}) on ${stance}/10 over ${surface} (${tintedBg}) = ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("self-hosted typography in index.css", () => {
  it("declares Inter and IBM Plex Mono and drops JetBrains Mono", () => {
    expect(readFontToken(indexCss, "sans")).toContain('"Inter"');
    const mono = readFontToken(indexCss, "mono");
    expect(mono).toContain('"IBM Plex Mono"');
    expect(mono).not.toContain("JetBrains Mono");
  });

  it("loads both families locally via @font-face with no third-party URLs", () => {
    const faces = Array.from(indexCss.matchAll(/@font-face\s*\{([^}]+)\}/g)).map((m) => m[1]);
    expect(faces.length).toBeGreaterThanOrEqual(2);

    const declaredFamilies = new Set<string>();
    for (const block of faces) {
      const familyMatch = block.match(/font-family:\s*"([^"]+)"/);
      const urlMatch = block.match(/url\("([^"]+)"\)/);
      expect(familyMatch, `missing font-family in @font-face:\n${block}`).not.toBeNull();
      expect(urlMatch, `missing url() in @font-face:\n${block}`).not.toBeNull();
      expect(block).toContain("font-display: swap");

      const fontUrl = urlMatch![1];
      expect(fontUrl.startsWith("/fonts/"), `expected local /fonts/ URL, got ${fontUrl}`).toBe(
        true,
      );
      expect(fontUrl).not.toMatch(/^https?:/);
      const fontDiskUrl = new URL(`../../../public${fontUrl}`, import.meta.url);
      expect(fs.existsSync(fontDiskUrl), `missing font file ${fontDiskUrl.pathname}`).toBe(true);
      declaredFamilies.add(familyMatch![1]);
    }

    expect(declaredFamilies.has("Inter")).toBe(true);
    expect(declaredFamilies.has("IBM Plex Mono")).toBe(true);
  });
});

describe("primitives.tsx text and focus contrast", () => {
  const colors = readColorTokens(indexCss);

  it("keeps disabled control text readable with a visible boundary on its raised background", () => {
    expect(contrastRatio(colors.muted, colors.hover)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.faint, colors.hover)).toBeGreaterThanOrEqual(3);
  });

  it("does not dim fall text below WCAG AA in Button or ErrorNote", () => {
    expect(primitivesSource).not.toContain("text-fall/80");
    expect(primitivesSource).not.toContain("text-fall/90");
    expect(
      contrastRatio(colors.fall, blendOver(colors.fall, colors.raised, 0.05)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps primary Button legible at rest and on hover over raised surfaces", () => {
    expect(
      contrastRatio(colors.rise, blendOver(colors.rise, colors.raised, 0.15)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(primitivesSource).toMatch(/primary:[\s\S]*hover:text-ink/);
    expect(
      contrastRatio(colors.ink, blendOver(colors.rise, colors.raised, 0.25)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("replaces outline-none with a high-contrast focus-visible outline on form controls", () => {
    expect(primitivesSource).not.toContain("focus:outline-none");
    expect(contrastRatio(colors.rise, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.rise, colors.raised)).toBeGreaterThanOrEqual(3);
  });
});

describe("signed-in app token discipline", () => {
  const colors = readColorTokens(indexCss);
  const sources = collectSignedInSources();
  const nonTokenSources = sources.filter((rel) => !TOKEN_FILES.has(rel));

  it("keeps TOKEN_FALLBACKS in exact parity with index.css", () => {
    const expected: Record<string, string> = {};
    for (const [name, hex] of Object.entries(colors)) {
      expected[`--color-${name}`] = hex;
    }
    for (const family of ["sans", "mono"] as const) {
      const value = readFontToken(indexCss, family);
      expect(value, `missing --font-${family}`).not.toBeNull();
      expected[`--font-${family}`] = value!;
    }
    expect(TOKEN_FALLBACKS).toEqual(expected);
  });

  it("has no hex colour literals outside the token files", () => {
    const hits: string[] = [];
    for (const rel of nonTokenSources) {
      const content = fs.readFileSync(new URL(rel, srcRootUrl), "utf8");
      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/#[0-9a-fA-F]{3,8}\b/.test(line)) {
          hits.push(`${rel}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(hits, `Unexpected hex literals:\n${hits.join("\n")}`).toEqual([]);
  });

  it("has no hardcoded fontFamily or font-family literals outside the token files", () => {
    const hits: string[] = [];
    for (const rel of nonTokenSources) {
      const content = fs.readFileSync(new URL(rel, srcRootUrl), "utf8");
      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/font(?:Family|-family)\s*:\s*["'`]/.test(line)) {
          hits.push(`${rel}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(hits, `Unexpected font literals:\n${hits.join("\n")}`).toEqual([]);
  });

  it("has no reduced-opacity text classes below 4.5:1 on surface, raised, or hover", () => {
    const failures: string[] = [];
    for (const rel of nonTokenSources) {
      if (rel.includes("__tests__")) continue;
      const content = fs.readFileSync(new URL(rel, srcRootUrl), "utf8");
      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        for (const match of line.matchAll(/\btext-([a-z-]+)\/(\d+)\b/g)) {
          const token = match[1];
          const alpha = Number(match[2]) / 100;
          const fg = colors[token];
          if (!fg) continue;
          for (const surface of SURFACE_TOKENS) {
            const bg = colors[surface];
            const ratio = contrastRatio(blendOver(fg, bg, alpha), bg);
            if (ratio < 4.5) {
              failures.push(
                `${rel}:${index + 1}: ${match[0]} on ${surface} = ${ratio.toFixed(2)}:1 (raw ${ratio.toFixed(4)})`,
              );
            }
          }
        }
      });
    }
    expect(failures, `Failing reduced-opacity text:\n${failures.join("\n")}`).toEqual([]);
  });
});
