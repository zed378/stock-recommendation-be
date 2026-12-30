// @vitest-environment node
import { describe, expect, it } from "vitest";

interface NodeFs {
  readFileSync(path: URL, encoding: "utf8"): string;
  existsSync(path: URL): boolean;
}
const fsSpecifier = "node:fs";
const fs = (await import(/* @vite-ignore */ fsSpecifier)) as NodeFs;

const landingCssUrl = new URL("../../landing/landing.css", import.meta.url);
const indexHtmlUrl = new URL("../../../index.html", import.meta.url);
const robotsTxtUrl = new URL("../../../public/robots.txt", import.meta.url);
const sitemapXmlUrl = new URL("../../../public/sitemap.xml", import.meta.url);
const ogImageUrl = new URL("../../../public/og-image.png", import.meta.url);
const nginxConfUrl = new URL("../../../nginx.conf", import.meta.url);

// Exact palette locked in docs/superpowers/plans/2026-12-30-landing-revamp.md section 5.2.
const LOCKED_LP_PALETTE: Record<string, string> = {
  "--lp-ink": "#0b0f14",
  "--lp-ink-raised": "#121821",
  "--lp-line": "rgb(230 237 243 / 0.16)",
  "--lp-text": "#e6edf3",
  "--lp-muted": "#9aa7b8",
  "--lp-faint": "#7a8594",
  "--lp-accent": "#4cc2b6",
  "--lp-accent-fill": "#26a69a",
  "--lp-down": "#e57373",
  "--lp-paper": "#eee9df",
  "--lp-paper-raised": "#f6f2ea",
  "--lp-paper-line": "rgb(21 26 33 / 0.18)",
  "--lp-paper-text": "#151a21",
  "--lp-paper-muted": "#4d5663",
  "--lp-paper-accent": "#0f6d66",
};

function readLpPaletteTokens(css: string): Record<string, string> {
  const lpBlock = css.match(/\.lp\s*\{([\s\S]*?)\}/);
  if (!lpBlock) throw new Error("Missing .lp root block in landing.css");
  const tokens: Record<string, string> = {};
  for (const match of lpBlock[1].matchAll(/(--lp-[a-z-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim().replace(/\s+/g, " ");
  }
  return tokens;
}

describe("landing.css invariants", () => {
  const css = fs.readFileSync(landingCssUrl, "utf8");

  it("keeps every --lp-* palette token name and value identical to the locked palette", () => {
    expect(readLpPaletteTokens(css)).toEqual(LOCKED_LP_PALETTE);
  });

  it("lowers the stack using data-placement=below-heading regardless of data-active", () => {
    expect(css).toMatch(/\.lp-stack\[data-placement="below-heading"\]\s+\.lp-stack-scene/);
    expect(css).not.toMatch(/\.lp-stack\[data-active\]\s+\.lp-stack-scene/);
  });

  it("ensures circular index markers with fixed width and aspect-ratio", () => {
    const indexBlock = css.match(/\.lp-index\s*\{([\s\S]*?)\}/);
    expect(indexBlock).not.toBeNull();
    expect(indexBlock![1]).toContain("width: 1.5rem");
    expect(indexBlock![1]).toContain("height: 1.5rem");
  });

  it("prints all revealed content and avoids sticky chrome in print media", () => {
    expect(css).toMatch(/@media print/);
  });

  it("removes decorative separator comments, tightens mobile stack spread, and uses one easing curve under no-preference motion", () => {
    expect(css).not.toMatch(/\/\*\s*-{4,}/);
    expect(css).toContain("--gap: calc(8px + var(--p) * 26px);");
    expect(css).toContain("cubic-bezier(0.22, 1, 0.36, 1)");
    expect(css).not.toMatch(/\btransition\s*:[^;]*\bease(?:-out)?\b/);
    expect(css).not.toMatch(/transition-property/);
    expect(css).not.toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});

describe("metadata and crawler files", () => {
  const html = fs.readFileSync(indexHtmlUrl, "utf8");
  const nginx = fs.readFileSync(nginxConfUrl, "utf8");

  it("sets Indonesian as the initial HTML language with description and Open Graph metadata", () => {
    expect(html).toMatch(/<html lang="id">/);
    expect(html).toMatch(/<title>AIDSS:[^<]+<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]+"/);
    expect(html).toMatch(/<meta property="og:title" content="[^"]+"/);
    expect(html).toMatch(/<meta property="og:description" content="[^"]+"/);
    expect(html).toMatch(/<meta property="og:image" content="[^"]*\/og-image\.png"/);
    // L4: not to be indexed until the claims and the legal question are reviewed.
    expect(html).toMatch(/<meta name="robots" content="noindex"/i);
    // No accuracy or performance claims in metadata.
    expect(html).not.toMatch(/akurat|terbukti|profit|accurate|proven|profitable/i);
  });

  it("ships a local social preview image", () => {
    expect(fs.existsSync(ogImageUrl)).toBe(true);
  });

  it("ships a neutral plain-text robots.txt and no sitemap.xml (L4)", () => {
    expect(fs.existsSync(robotsTxtUrl)).toBe(true);
    const robots = fs.readFileSync(robotsTxtUrl, "utf8");
    expect(robots).not.toMatch(/<html|<!doctype/i);
    expect(robots).toMatch(/^User-agent:\s*\*/m);
    // L4 undecided: neither invite nor block indexing.
    expect(robots).not.toMatch(/^\s*(Disallow|Allow|Sitemap)\s*:/im);
    expect(fs.existsSync(sitemapXmlUrl)).toBe(false);
  });

  it("configures nginx for pre-rendered landing, crawler 404, font cache, and repeated security headers", () => {
    expect(nginx).toMatch(/location = \/robots\.txt/);
    expect(nginx).toMatch(/location = \/sitemap\.xml[\s\S]*?return 404|location = \/sitemap\.xml[\s\S]*?=404/);
    expect(nginx).toMatch(/location \/fonts\//);
    expect(nginx).toMatch(/location = \/[\s\S]*?landing\.html/);

    // Locations that set Cache-Control drop server-level add_header in nginx.
    for (const pattern of [
      /location = \/index\.html\s*\{([\s\S]*?)\}/,
      /location = \/robots\.txt\s*\{([\s\S]*?)\}/,
      /location \/fonts\/\s*\{([\s\S]*?)\}/,
      /location \/static\/\s*\{([\s\S]*?)\}/,
      /location = \/\s*\{([\s\S]*?)\}/,
    ]) {
      const match = nginx.match(pattern);
      expect(match, `missing block matching ${pattern}`).not.toBeNull();
      const body = match![1];
      expect(body).toContain('X-Content-Type-Options "nosniff"');
      expect(body).toContain('X-Frame-Options "DENY"');
      expect(body).toContain('Referrer-Policy "strict-origin-when-cross-origin"');
    }
  });
});
