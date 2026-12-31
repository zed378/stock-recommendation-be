import type { MessageKey } from "../../i18n/messages";

// These values illustrate the interface. They never feed analysis or orders.
export const demoData = {
  symbol: "DEMO-A",
  timestamp: "2026-12-30T09:00:00Z",
  confidence: 68,
  weights: [
    { key: "coverage", weight: 40 },
    { key: "agreement", weight: 40 },
    { key: "balance", weight: 20 },
  ],
  historical: [100, 98, 101, 100, 103, 102, 105, 104, 106, 105, 107, 106],
  projected: [106, 107, 105, 108, 107, 109],
  evidence: {
    support: ["landing.demo.support.trend", "landing.demo.support.cash"],
    conflict: ["landing.demo.conflict.volume", "landing.demo.conflict.coverage"],
  } satisfies Record<string, MessageKey[]>,
} as const;

export type DemoAnalysisMode = "standard" | "tradingAgents";
export type DemoEvidenceSide = keyof typeof demoData.evidence;
