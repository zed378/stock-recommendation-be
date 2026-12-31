import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Backdrop } from "@/components/Backdrop";
import { TOKEN_FALLBACKS, readToken, withAlpha } from "@/components/tokens";

afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty("--color-rise");
  document.documentElement.style.removeProperty("--color-muted");
  document.documentElement.style.removeProperty("--font-mono");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("readToken", () => {
  it("falls back to TOKEN_FALLBACKS when custom properties are unset in jsdom", () => {
    expect(readToken("--color-rise")).toBe(TOKEN_FALLBACKS["--color-rise"]);
    expect(readToken("--font-mono")).toBe(TOKEN_FALLBACKS["--font-mono"]);
  });

  it("reads the live CSS custom property value from documentElement", () => {
    const customColor = ["#", "11", "22", "33"].join("");
    document.documentElement.style.setProperty("--color-rise", customColor);
    expect(readToken("--color-rise")).toBe(customColor);
  });
});

describe("withAlpha", () => {
  it("appends hex alpha to 6-digit hex colors", () => {
    expect(withAlpha(TOKEN_FALLBACKS["--color-rise"], 0x33 / 255)).toBe(
      `${TOKEN_FALLBACKS["--color-rise"]}33`,
    );
  });

  it("expands 3-digit hex colors before appending alpha", () => {
    const shortHex = ["#", "0", "f", "0"].join("");
    expect(withAlpha(shortHex, 0.2)).toBe(["#", "00", "ff", "00", "33"].join(""));
  });

  it("converts rgb strings to rgba and clamps alpha", () => {
    expect(withAlpha("rgb(38, 166, 154)", 0.2)).toBe("rgba(38, 166, 154, 0.2)");
    expect(withAlpha("rgb(38 166 154)", 2)).toBe("rgba(38, 166, 154, 1)");
  });

  it("returns unparseable strings unchanged", () => {
    expect(withAlpha("currentColor", 0.5)).toBe("currentColor");
  });
});

describe("Backdrop theme tokens", () => {
  it("reads link and point colours from CSS custom properties", () => {
    const linkToken = ["#", "12", "34", "56"].join("");
    const pointToken = ["#", "ab", "cd", "ef"].join("");
    document.documentElement.style.setProperty("--color-rise", linkToken);
    document.documentElement.style.setProperty("--color-muted", pointToken);

    const strokes: string[] = [];
    const fills: string[] = [];
    const ctx = {
      set strokeStyle(value: string) {
        strokes.push(value);
      },
      set fillStyle(value: string) {
        fills.push(value);
      },
      globalAlpha: 1,
      lineWidth: 1,
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
    vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: true }));

    render(<Backdrop />);

    expect(fills).toContain(pointToken);
    // With width/height 0 in jsdom every point sits at (0, 0), so links are drawn.
    expect(strokes).toContain(linkToken);
  });

  it("stops and restarts the backdrop when the motion preference changes", () => {
    const motion = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => motion);
    const request = vi.fn().mockReturnValue(12);
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", request);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(),
      lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const { unmount } = render(<Backdrop />);
    expect(request).not.toHaveBeenCalled();
    motion.matches = false;
    motion.dispatchEvent(new Event("change"));
    expect(request).toHaveBeenCalledOnce();
    motion.matches = true;
    motion.dispatchEvent(new Event("change"));
    expect(cancel).toHaveBeenCalledWith(12);
    unmount();
    motion.matches = false;
    motion.dispatchEvent(new Event("change"));
    expect(request).toHaveBeenCalledOnce();
  });
});
