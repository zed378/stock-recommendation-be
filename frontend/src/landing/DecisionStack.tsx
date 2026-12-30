import type { Ref } from "react";

/**
 * The page's five-layer illustration: data, measurement, analysis, counter-evidence check, and calibration.
 *
 * Every drawing is schematic with no axis, scale, number, or ticker, so nothing can be misread as market data.
 */

type Walk = { o: number; h: number; l: number; c: number };

// A fixed pseudo-random walk so the drawing is identical on every render and machine.
function walk(count: number, seed: number): Walk[] {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out: Walk[] = [];
  let value = 100;
  for (let i = 0; i < count; i += 1) {
    const o = value;
    const c = o + (next() - 0.46) * 7;
    out.push({ o, c, h: Math.max(o, c) + next() * 3, l: Math.min(o, c) - next() * 3 });
    value = c;
  }
  return out;
}

const SERIES = walk(26, 7);

function scale(values: number[], top: number, bottom: number) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return (v: number) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top);
}

function DataPlane() {
  const y = scale(SERIES.flatMap((k) => [k.h, k.l]), 22, 178);
  const step = 272 / SERIES.length;
  return (
    <svg viewBox="0 0 300 200" fill="none" aria-hidden="true">
      {SERIES.map((k, i) => {
        const x = 14 + i * step + step / 2;
        const up = k.c >= k.o;
        const color = up ? "var(--lp-accent)" : "var(--lp-down)";
        const top = y(Math.max(k.o, k.c));
        const bottom = y(Math.min(k.o, k.c));
        return (
          <g key={i} stroke={color} fill={color}>
            <line x1={x} x2={x} y1={y(k.h)} y2={y(k.l)} strokeWidth="1" />
            <rect x={x - 3} y={top} width="6" height={Math.max(bottom - top, 1.5)} stroke="none" />
          </g>
        );
      })}
    </svg>
  );
}

function MeasurementPlane() {
  const closes = SERIES.map((k) => k.c);
  const y = scale(closes, 26, 128);
  const step = 272 / (closes.length - 1);
  const px = (i: number) => 14 + i * step;
  const sma = closes.map((_, i) => {
    const from = Math.max(0, i - 5);
    const slice = closes.slice(from, i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
  const line = (values: number[]) => values.map((v, i) => `${px(i)},${y(v)}`).join(" ");
  const band = [
    ...sma.map((v, i) => `${px(i)},${y(v + 4)}`),
    ...sma.map((_, i) => `${px(sma.length - 1 - i)},${y(sma[sma.length - 1 - i] - 4)}`),
  ].join(" ");
  const wave = Array.from({ length: 27 }, (_, i) => {
    const level = 175 + Math.sin(i / 2.2) * 7 + Math.sin(i / 5.1) * 5;
    return `${14 + i * 10.4},${level}`;
  }).join(" ");
  return (
    <svg viewBox="0 0 300 200" fill="none" aria-hidden="true">
      <polygon points={band} fill="var(--lp-accent)" opacity="0.1" />
      <polyline points={line(closes)} stroke="currentColor" strokeWidth="1.4" />
      <polyline points={line(sma)} stroke="var(--lp-accent)" strokeWidth="1.4" strokeDasharray="4 3" />
      <line x1="14" x2="286" y1="160" y2="160" stroke="currentColor" opacity="0.25" strokeDasharray="1 3" />
      <line x1="14" x2="286" y1="190" y2="190" stroke="currentColor" opacity="0.25" strokeDasharray="1 3" />
      <polyline points={wave} stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

// Three analyzer lanes (technical, fundamental, news) converging into one synthesis block.
function AnalysisPlane() {
  return (
    <svg viewBox="0 0 300 200" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.2" opacity="0.55">
        <path d="M168 48 H206 V100 H226" />
        <path d="M168 100 H226" />
        <path d="M168 152 H206 V100 H226" />
      </g>

      <rect x="22" y="28" width="146" height="40" rx="2" stroke="var(--lp-accent)" strokeWidth="1.4" />
      <polyline points="38,56 58,48 76,54 96,39 116,44 136,36 152,40" stroke="var(--lp-accent)" strokeWidth="1.4" />

      <rect x="22" y="80" width="146" height="40" rx="2" stroke="currentColor" strokeWidth="1.3" opacity="0.85" />
      <rect x="40" y="96" width="18" height="16" fill="currentColor" opacity="0.5" />
      <rect x="68" y="88" width="18" height="24" fill="currentColor" opacity="0.65" />
      <rect x="96" y="92" width="18" height="20" fill="currentColor" opacity="0.5" />
      <rect x="124" y="85" width="18" height="27" fill="currentColor" opacity="0.7" />

      <rect x="22" y="132" width="146" height="40" rx="2" stroke="currentColor" strokeWidth="1.3" opacity="0.75" />
      <g stroke="currentColor" strokeWidth="2" opacity="0.65">
        <line x1="38" y1="145" x2="148" y2="145" />
        <line x1="38" y1="154" x2="132" y2="154" />
        <line x1="38" y1="163" x2="112" y2="163" />
      </g>

      <rect x="226" y="72" width="52" height="56" rx="2" stroke="var(--lp-accent)" strokeWidth="1.6" />
      <g stroke="currentColor" strokeWidth="1.3" opacity="0.7">
        <line x1="238" y1="88" x2="266" y2="88" />
        <line x1="238" y1="100" x2="262" y2="100" />
        <line x1="238" y1="112" x2="256" y2="112" />
      </g>
    </svg>
  );
}

// Opposing columns weighed across a divider to represent the mandatory counter-evidence check.
function CheckPlane() {
  return (
    <svg viewBox="0 0 300 200" fill="none" aria-hidden="true">
      <rect x="24" y="28" width="252" height="144" rx="3" stroke="currentColor" strokeWidth="1.1" opacity="0.4" />
      <line x1="150" y1="44" x2="150" y2="156" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" />

      <g fill="var(--lp-accent)" opacity="0.7">
        <rect x="48" y="54" width="84" height="12" rx="1" />
        <rect x="48" y="78" width="72" height="12" rx="1" />
        <rect x="48" y="102" width="60" height="12" rx="1" />
      </g>
      <g fill="var(--lp-down)" opacity="0.7">
        <rect x="168" y="54" width="84" height="12" rx="1" />
        <rect x="168" y="78" width="68" height="12" rx="1" />
        <rect x="168" y="102" width="52" height="12" rx="1" />
      </g>

      <rect x="96" y="132" width="108" height="24" rx="2" stroke="var(--lp-accent)" strokeWidth="1.5" fill="var(--lp-ink)" />
      <path d="M138 144 L147 151 L164 136" stroke="var(--lp-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StancePlane() {
  const chips = [0, 1, 2, 3, 4, 5];
  return (
    <svg viewBox="0 0 300 200" fill="none" aria-hidden="true">
      {chips.map((c) => (
        <rect
          key={c}
          x={22 + (c % 3) * 88}
          y={26 + Math.floor(c / 3) * 32}
          width="76"
          height="22"
          rx="2"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.7"
        />
      ))}
      <rect x="22" y="102" width="256" height="9" rx="2" stroke="var(--lp-accent)" strokeWidth="1.2" />
      <rect x="22" y="122" width="256" height="9" rx="2" stroke="currentColor" strokeWidth="1.1" opacity="0.7" />
      <g stroke="currentColor" strokeWidth="1.1" strokeDasharray="4 3" opacity="0.8">
        <line x1="22" x2="278" y1="152" y2="152" />
        <line x1="22" x2="278" y1="170" y2="170" />
        <line x1="22" x2="278" y1="188" y2="188" />
      </g>
    </svg>
  );
}

const PLANES = [DataPlane, MeasurementPlane, AnalysisPlane, CheckPlane, StancePlane] as const;

export function DecisionStack({
  active,
  placement,
  ref,
}: {
  /** Index (0 to 4) of the layer to bring forward and highlight; omit to show the stack at rest. */
  active?: number;
  /** Lowers the rotated scene so it never crosses a heading placed directly above it. */
  placement?: "below-heading";
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      className="lp-stack"
      data-active={active}
      data-placement={placement}
      aria-hidden="true"
    >
      <div className="lp-stack-scene">
        <div className="lp-stack-ground" />
        {PLANES.map((Plane, i) => (
          <div key={i} className="lp-plane" data-i={i} style={{ "--i": i } as React.CSSProperties}>
            <Plane />
          </div>
        ))}
      </div>
    </div>
  );
}
