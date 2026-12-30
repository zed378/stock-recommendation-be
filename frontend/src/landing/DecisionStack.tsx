import type { Ref } from "react";

type Walk = { o: number; h: number; l: number; c: number };

// Keep the drawing identical across prerender and hydration. Omit scales and tickers to avoid implying real prices.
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

function IndicatorPlane() {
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

function AnalysisPlane() {
  return (
    <svg viewBox="0 0 300 200" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      {[20, 118, 216].map(x => <rect key={x} x={x} y="28" width="64" height="74" rx="3" />)}
      <path stroke="var(--lp-accent)" d="M28 84 42 61 56 70 76 42 M127 45h46 M225 45h46" />
      <path d="M127 59h46m-46 14h46m-46 14h46 M141 54v38 M159 54v38" />
      <path d="M225 56h21v20h-21z M252 57h19m-19 9h19m-19 9h19m-46 11h46" />
      <path d="M52 102v32h196v-32 M150 102v54" strokeDasharray="4 3" />
      <circle cx="150" cy="164" r="8" stroke="var(--lp-accent)" />
    </svg>
  );
}

function CounterEvidencePlane() {
  return (
    <svg viewBox="0 0 300 200" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M28 32h103v94H28z M169 32h103v94H169z M79 126v33h48 M221 126v33h-48" />
      <path d="M39 55h14m-7-7v14 M39 81h14m-7-7v14 M39 107h14m-7-7v14" stroke="var(--lp-accent)" />
      <path d="M180 55h14 M180 81h14 M180 107h14" stroke="var(--lp-down)" />
      {[55, 81, 107].map(y => <path key={y} d={`M62 ${y}h56 M203 ${y}h56`} />)}
      <circle cx="150" cy="159" r="19" />
      <path d="m141 159 6 6 12-14" stroke="var(--lp-accent)" strokeWidth="2.5" />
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

const PLANES = [DataPlane, IndicatorPlane, AnalysisPlane, CounterEvidencePlane, StancePlane] as const;

export function DecisionStack({
  active,
  placement,
  ref,
}: {
  active?: number;
  placement: "hero" | "below-heading";
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className="lp-stack" data-placement={placement} data-active={active} aria-hidden="true">
      <div className="lp-stack-scene">
        {PLANES.map((Plane, i) => (
          <div key={i} className="lp-plane" data-i={i} style={{ "--i": i - 2 } as React.CSSProperties}>
            <Plane />
          </div>
        ))}
      </div>
    </div>
  );
}
