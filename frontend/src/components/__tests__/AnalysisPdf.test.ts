// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildAnalysisPdf, type ExportInput } from "@/export/analysisPdf";

const { documents, runs, images } = vi.hoisted(() => ({
  documents: [] as import("jspdf").jsPDF[],
  runs: [] as { page: number; text: string; left: number; right: number; y: number; size: number }[],
  images: [] as { page: number; y: number }[],
}));

// Vitest stubs CSS modules; read the real token source to mirror Vite's ?raw import.
vi.mock("@/design-system/tokens.css?raw", async () => {
  const { readFile } = await import("node:fs/promises");
  return { default: await readFile(new URL("../../design-system/tokens.css", import.meta.url), "utf8") };
});

vi.mock("jspdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf")>();
  return {
    ...actual,
    jsPDF: vi.fn(function (options: ConstructorParameters<typeof actual.jsPDF>[0]) {
      const doc = new actual.jsPDF(options);
      const originalText = doc.text.bind(doc);
      doc.text = (...args: Parameters<typeof originalText>) => {
        const value = Array.isArray(args[0]) ? args[0].join(" ") : args[0];
        const width = doc.getTextWidth(value);
        const align = (args[3] as { align?: string } | undefined)?.align;
        const left = args[1] - (align === "right" ? width : align === "center" ? width / 2 : 0);
        runs.push({ page: doc.getCurrentPageInfo().pageNumber, text: value,
          left, right: left + width, y: args[2], size: doc.getFontSize() });
        return originalText(...args);
      };
      const originalImage = doc.addImage.bind(doc);
      doc.addImage = ((...args: Parameters<typeof originalImage>) => {
        // jsPDF's last overload is ImageOptions; the renderer uses its positional overload.
        const positional = args as unknown as unknown[];
        images.push({ page: doc.getCurrentPageInfo().pageNumber, y: Number(positional[3]) });
        return originalImage(...args);
      }) as typeof doc.addImage;
      documents.push(doc);
      return doc;
    }),
  };
});

function fixture(overrides: Partial<ExportInput> = {}): ExportInput {
  return {
    ticker: "DEMO", language: "en", timeframe: "1d", generatedAt: "31 December 2026, 22:30 WIB",
    agents: {},
    labels: {
      title: "AI Analysis", generated: "Generated", timeframe: "Timeframe",
      recommendation: "Recommendation", confidence: "Confidence", horizon: "Horizon",
      entry: "Entry", target: "Target", stop: "Stop", rationale: "Rationale", strategy: "Strategy",
      notHolding: "Not holding", holding: "Holding", conditions: "Conditions",
      invalidatedIf: "Invalidated if", agents: "Agent findings", disclaimer: "Disclaimer",
      disclaimerBody: "This is a synthetic PDF fixture. Not investment advice.", page: "Page",
    },
    ...overrides,
  };
}

beforeEach(() => {
  documents.length = 0;
  runs.length = 0;
  images.length = 0;
});

describe("AI analysis PDF layout", () => {
  it.each(["en", "id"])("keeps every original analysis detail in the default visual layout (%s)", async language => {
    const expected: string[] = [];
    const detail = (name: string, words = 110) => {
      const tokens = Array.from({ length: words }, (_, index) => `${name}_detail_${String(index).padStart(3, "0")}`);
      expected.push(...tokens);
      return tokens.join(" ");
    };
    const guidance = (name: string) => ({
      position: name === "entry" ? "not_holding" : "holding",
      stance: name === "entry" ? "wait_for_level" as const : "maintain" as const,
      rationale: detail(name + "rationale"),
      conditions: [detail(name + "conditiona"), detail(name + "conditionb")],
      invalidated_if: [detail(name + "invalidationa"), detail(name + "invalidationb")],
      reference_levels: { support: "9123.456789", resistance: "10456.789123" },
    });
    const proseFields = [
      "summary", "reasoning", "thesis", "rationale", "assessment", "interpretation",
      "notes", "agreements", "disagreements", "supporting_signals", "supporting_factors",
      "signals", "conflicting_factors", "risk_factors", "watch_items",
      "bullish_scenario", "bearish_scenario", "regime", "key_drivers", "sector_note",
      "level_commentary", "conflicting_signals", "valuation_note", "growth_note", "balance_sheet_note",
      "concerns", "key_themes", "notable_events", "notable_posts", "mood_label",
      "key_arguments", "counter_points", "invalidation_conditions", "position_sizing_note",
      "risk_posture", "evaluation", "risk_arguments", "recommended_adjustments",
      "investment_plan", "bull_case_summary", "bear_case_summary", "key_catalysts", "key_risks",
      "decision_summary", "key_conditions", "risk_adjusted_rationale", "lessons_applied",
    ];
    const input = fixture({
      language,
      marketData: { status: "ready", timeframe: "1d", bars: [
        { timestamp: "2026-12-29T09:00:00Z", open: "9400", high: "9600", low: "9300", close: "9500", volume: "1200" },
      ] },
      recommendation: {
        label: "watchlist", confidence: 68, horizon: "medium", language,
        support_level: "9123.456789", resistance_level: "10456.789123",
        target_price: "10876.123456", target_price_method: detail("targetmethod"),
        suggested_stop: "9012.987654", suggested_stop_method: detail("stopmethod"),
        reasoning: detail("recommendation", 240),
        supporting_factors: Array.from({ length: 4 }, (_, index) => detail("support" + String.fromCharCode(97 + index))),
        conflicting_factors: Array.from({ length: 7 }, (_, index) => detail("conflict" + String.fromCharCode(97 + index))),
        risk_factors: [detail("riska"), detail("riskb")],
        bullish_scenario: detail("bullscenario"), bearish_scenario: detail("bearscenario"),
        confidence_basis: { explanation: detail("calibration"), components: { coverage: 0.9 } },
      } as NonNullable<ExportInput["recommendation"]>,
      strategy: {
        ticker: "DEMO", label: "watchlist", confidence: 68, as_of: "2026-12-29T09:00:00Z",
        disclaimer: "Synthetic fixture only.", not_holding: guidance("entry"), holding: guidance("holding"),
      } as NonNullable<ExportInput["strategy"]>,
      agents: Object.fromEntries(["technical", "news"].map(agent => [agent, Object.fromEntries(
        proseFields.map(key => [key, [detail(agent + key.replace(/_/g, ""))]]),
      )])),
    });
    await buildAnalysisPdf(input);
    const text = runs.map(run => run.text).join(" ");
    // Check all unique source words, including continuations in the longer column.
    // End markers alone would miss a shortened middle or omitted agent prose field.
    expect((text.match(/[a-z]+_detail_\d{3}/g) ?? []).sort()).toEqual(expected.sort());
    for (const value of ["9123.456789", "10456.789123", "10876.123456", "9012.987654"]) {
      expect(text).toContain(value);
    }
    expect(text).toContain(input.labels.disclaimerBody);
    expect(text).toContain(language === "id" ? "Harga dan volume" : "Price and volume");
    expect(documents[0].getNumberOfPages()).toBeGreaterThan(10);
  });

  it.each(["100", "1e-300", "1.79e308"])("renders a single flat observation at %s without a broken price scale", async price => {
    await buildAnalysisPdf(fixture({ marketData: { status: "ready", timeframe: "1d", bars: [
      { timestamp: "2026-12-29T09:00:00Z", open: price, high: price, low: price, close: price, volume: null },
    ] } }));
    const text = runs.map(run => run.text).join(" ");
    expect(text).toContain("Price and volume");
    expect(text).toContain("Volume unavailable");
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it("renders vector price, volume and recorded calibration visuals with their context", async () => {
    await buildAnalysisPdf(fixture({
      marketData: { status: "ready", timeframe: "1d", bars: [
        { timestamp: "2026-12-29T09:00:00Z", open: "90", high: "96", low: "89", close: "95", volume: "1200", data_source: "synthetic-feed" },
        { timestamp: "2026-12-30T09:00:00Z", open: "95", high: "97", low: "91", close: "92", volume: "0", data_source: "synthetic-feed" },
      ] },
      recommendation: { label: "watchlist", confidence: 64, horizon: "medium", support_level: "90", target_price: "97", target_price_method: "Synthetic resistance",
        confidence_basis: { components: { coverage: 0.8, agreement: 0, balance: 0.7 }, signals: [
          { agent: "technical_analyzer", direction: 1, sufficiency: "sufficient" },
          { agent: "news_analyzer", direction: -1, sufficiency: "partial" },
          { agent: "fundamental_analyzer", direction: 0, sufficiency: "insufficient" },
        ] },
      } as unknown as NonNullable<ExportInput["recommendation"]>,
    } as Partial<ExportInput>));
    const text = runs.map(run => run.text).join(" ");
    expect(text).toContain("Price and volume");
    expect(text).toContain("Volume");
    expect(text).toContain("synthetic-feed");
    expect(text).toContain("Recorded agent signals");
    expect(text).toContain("Bullish");
    expect(text).toContain("Bearish");
    expect(text).toContain("Insufficient");
    expect(text).toContain("80%");
    expect(text).not.toContain("NaN");
    expect(images.length).toBe(documents[0].getNumberOfPages() * 2);
    expect(documents[0].output()).toContain(" re");
  });

  it("labels unavailable market data and never turns invalid calibration values into scores", async () => {
    await buildAnalysisPdf(fixture({
      marketData: { status: "unavailable", timeframe: "1d", bars: [] },
      recommendation: { label: "watchlist", confidence: 0, confidence_basis: {
        components: { coverage: null, agreement: 2, balance: "0.9" },
        signals: [{ agent: "synthetic", direction: null, sufficiency: "insufficient" }],
      } } as unknown as NonNullable<ExportInput["recommendation"]>,
    } as Partial<ExportInput>));
    const text = runs.map(run => run.text).join(" ");
    expect(text).toContain("Price chart unavailable");
    expect(text).toContain("Unavailable");
    expect(text).not.toContain("200%");
    expect(text).not.toContain("90%");
    expect(text).not.toContain("NaN");
  });

  it("keeps complete opposing factors and strategy evidence in long visual panels", async () => {
    const factors = Array.from({ length: 34 }, (_, index) => `SYNTHETIC FACTOR ${index}: ` + "Recorded evidence. ".repeat(6));
    await buildAnalysisPdf(fixture({ recommendation: {
      label: "watchlist", confidence: 40, supporting_factors: factors,
      conflicting_factors: factors.map(line => "COUNTER " + line), risk_factors: ["LAST RISK FACTOR"],
    } as NonNullable<ExportInput["recommendation"]> }));
    const text = runs.map(run => run.text).join(" ");
    expect(text).toContain("SYNTHETIC FACTOR 33:");
    expect(text).toContain("COUNTER SYNTHETIC FACTOR 33:");
    expect(text).toContain("LAST RISK FACTOR");
    for (const run of runs.filter(run => run.text.trim())) {
      expect(run.left, run.text).toBeGreaterThanOrEqual(47);
      expect(run.right, run.text).toBeLessThanOrEqual(documents[0].internal.pageSize.getWidth() - 47);
    }
  });

  it("repeats the project logo in the header and footer of every page", async () => {
    await buildAnalysisPdf(fixture({ agents: { synthetic: { summary: "Synthetic long analysis. ".repeat(900) } } }));
    const doc = documents[0];
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    for (let page = 1; page <= doc.getNumberOfPages(); page++) {
      expect(images.some(image => image.page === page && image.y < 80)).toBe(true);
      expect(images.some(image => image.page === page && image.y > 760)).toBe(true);
      expect(runs.some(run => run.page === page && run.y > 760 && run.text.includes(page + " / " + doc.getNumberOfPages()))).toBe(true);
    }
  });

  it("normalizes unsupported financial symbols before measuring and writing text", async () => {
    await buildAnalysisPdf(fixture({ agents: { synthetic: {
      summary: "Synthetic condition: close ≥ support; risk ≤ limit → wait; change −2% × 2 ≠ certainty.",
    } } }));
    const body = runs.map(run => run.text).join(" ");
    expect(body).toContain("close >= support");
    expect(body).toContain("risk <= limit -> wait");
    expect(body).toContain("change -2% x 2 != certainty");
    expect(body).not.toMatch(/[≥≤→−×≠]/u);
  });

  it("keeps long paragraphs, source URLs and metadata inside the printable width", async () => {
    await buildAnalysisPdf(fixture({
      ticker: "DEMO_".repeat(36), generatedAt: "A deliberately long export date. ".repeat(5),
      agents: { synthetic: { summary: "Synthetic prose. ".repeat(350), notes: ["https://example.invalid/" + "source-identifier-".repeat(50)] } },
    }));
    const right = documents[0].internal.pageSize.getWidth() - 47;
    for (const run of runs.filter(run => run.text.trim())) {
      expect(run.left, run.text).toBeGreaterThanOrEqual(47);
      expect(run.right, run.text).toBeLessThanOrEqual(right);
    }
  });

  it("reserves header and footer bands on continuation pages", async () => {
    await buildAnalysisPdf(fixture({ agents: { synthetic: { summary: "Synthetic evidence paragraph. ".repeat(1400) } } }));
    const body = runs.filter(run => run.page > 1 && run.size >= 9.5);
    expect(body.length).toBeGreaterThan(20);
    for (const run of body) {
      expect(run.y, run.text).toBeGreaterThanOrEqual(108);
      expect(run.y, run.text).toBeLessThanOrEqual(760);
    }
  });

  it("starts the disclaimer on a separate branded page", async () => {
    await buildAnalysisPdf(fixture({ agents: { synthetic: { summary: "Short synthetic finding." } } }));
    const finding = runs.find(run => run.text === "Short synthetic finding.");
    const disclaimer = runs.find(run => run.text.startsWith("This is a synthetic PDF fixture."));
    expect(disclaimer!.page).toBeGreaterThan(finding!.page);
    expect(disclaimer!.page).toBe(documents[0].getNumberOfPages());
  });

  it("keeps each agent heading with the start of its evidence", async () => {
    const agents = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [
      "agent_" + index,
      { summary: "SYNTHETIC EVIDENCE " + index + ": " + "A formatting fixture. ".repeat(15) },
    ]));
    await buildAnalysisPdf(fixture({ agents }));
    for (let index = 0; index < 40; index++) {
      const heading = runs.find(run => run.text === "Agent " + index);
      const evidence = runs.find(run => run.text.startsWith("SYNTHETIC EVIDENCE " + index + ":"));
      expect(heading!.page).toBe(evidence!.page);
    }
  });

  it("keeps the strategy section title with its first guidance group", async () => {
    for (const words of [100, 130, 160, 190, 220, 250, 280, 310, 340]) {
      runs.length = 0;
      await buildAnalysisPdf(fixture({
        recommendation: { label: "watchlist", confidence: 0, reasoning: "Synthetic evidence. ".repeat(words) } as NonNullable<ExportInput["recommendation"]>,
        strategy: {
          not_holding: { stance: "wait_for_level", rationale: "Synthetic guidance. ".repeat(8) },
          holding: { stance: "maintain", rationale: "Synthetic guidance." },
        } as NonNullable<ExportInput["strategy"]>,
      }));
      const title = runs.find(run => run.text === "Strategy");
      const guidance = runs.find(run => run.text === "Not holding");
      expect(title!.page, "paragraph size " + words).toBe(guidance!.page);
    }
  });

  it("emits a real text PDF, including the unchanged disclaimer and zero confidence", async () => {
    const input = fixture();
    input.recommendation = { label: "watchlist", confidence: 0, reasoning: "Synthetic only." } as NonNullable<ExportInput["recommendation"]>;
    const blob = await buildAnalysisPdf(input);
    expect((await blob.text()).startsWith("%PDF-")).toBe(true);
    expect(runs.some(run => run.text.includes("This is a synthetic PDF fixture."))).toBe(true);
    expect(runs.some(run => run.text === "Confidence: 0")).toBe(true);
  });
});
