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
