// @vitest-environment node
import { describe, expect, it } from "vitest";

const fsModule = "node:fs";
const { readFileSync } = await import(/* @vite-ignore */ fsModule) as {
  readFileSync(path: URL, encoding: "utf8"): string;
};
const read = (name: string) => readFileSync(new URL(`../../design-system/${name}.css`, import.meta.url), "utf8");
const colors = Object.fromEntries([...read("tokens").matchAll(/--color-([\w-]+):\s*(#[\da-f]{6})/gi)]
  .map((match) => [match[1], match[2]]));

function luminance(hex: string) {
  const rgb = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

describe("public design contrast", () => {
  for (const surface of ["obsidian", "forest", "graphite"]) {
    for (const ink of ["text-primary", "text-muted", "teal", "champagne", "positive", "negative"]) {
      it(`${ink} is AA readable on ${surface}`, () => {
        const pair = [luminance(colors[ink]), luminance(colors[surface])].sort((a, b) => a - b);
        expect((pair[1] + 0.05) / (pair[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  for (const surface of ["ivory", "paper"]) {
    for (const ink of ["ink-light", "muted-light", "teal-ink", "champagne-ink", "negative-ink"]) {
      it(`${ink} is AA readable on ${surface}`, () => {
        const pair = [luminance(colors[ink]), luminance(colors[surface])].sort((a, b) => a - b);
        expect((pair[1] + 0.05) / (pair[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("keeps theme overrides inside public surfaces", () => {
    expect(read("theme")).not.toMatch(/(?:^|})\s*(?:body|html|:root)\s*{/);
    expect(read("theme")).not.toMatch(/--color-(?:surface|raised|ink|muted):/);
  });

  it("removes animation and transitions under reduced motion", () => {
    const reduced = read("motion").split("prefers-reduced-motion: reduce")[1];
    expect(reduced).toContain("animation: none !important");
    expect(reduced).toContain("transition: none !important");
    expect(reduced).toContain("scroll-behavior: auto !important");
  });
});
