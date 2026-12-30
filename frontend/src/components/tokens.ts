// Fallback mirror of the @theme tokens in index.css for environments without
// loaded stylesheets (such as jsdom). DesignTokens.test.ts asserts parity.
export const TOKEN_FALLBACKS = {
  "--color-surface": "#0b0f14",
  "--color-raised": "#121821",
  "--color-hover": "#1a2230",
  "--color-line": "#1e2733",
  "--color-ink": "#e6edf3",
  "--color-muted": "#9aa7b8",
  "--color-faint": "#7a8a9e",
  "--color-rise": "#26a69a",
  "--color-fall": "#ef5350",
  "--color-buy": "#26a69a",
  "--color-hold": "#7c98ba",
  "--color-watch": "#b8893f",
  "--color-sell": "#ef5350",
  "--font-sans": '"Inter", ui-sans-serif, system-ui, sans-serif',
  "--font-mono": '"IBM Plex Mono", ui-monospace, "SF Mono", monospace',
} as const;

export type TokenName = keyof typeof TOKEN_FALLBACKS;

export function readToken(name: TokenName): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return TOKEN_FALLBACKS[name];
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || TOKEN_FALLBACKS[name];
}

export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const channel = Math.round(clamped * 255)
      .toString(16)
      .padStart(2, "0");
    return `${trimmed}${channel}`;
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .slice(1)
      .split("")
      .map((digit) => `${digit}${digit}`)
      .join("");
    const channel = Math.round(clamped * 255)
      .toString(16)
      .padStart(2, "0");
    return `#${expanded}${channel}`;
  }
  const rgb = trimmed.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/);
  if (rgb) {
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${clamped})`;
  }
  return trimmed;
}
