/** Render an owner-provided stored API snapshot without network or model calls. */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const [inputPath, outputPath = "../output/pdf"] = process.argv.slice(2);
if (!inputPath) throw new Error("Usage: node scripts/render-stored-analysis-pdf.mjs <snapshot.json> [output-directory]");
const snapshot = JSON.parse(await readFile(path.resolve(inputPath), "utf8"));
const { analysis, strategy, candles } = snapshot;
if (!analysis?.ticker || !analysis.timeframe || !analysis.analysis_result_id) {
  throw new Error("The snapshot must identify the stored asset, timeframe and analysis result.");
}
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.resolve(outputPath);
const server = await createServer({ root, configFile: path.join(root, "vite.config.ts"), server: { middlewareMode: true } });
try {
  const { buildAnalysisPdf } = await server.ssrLoadModule("/src/export/analysisPdf.ts");
  const { locales } = await server.ssrLoadModule("/src/i18n/messages.ts");
  const labelKeys = {
    title: "analysis.title", generated: "export.generated", timeframe: "export.timeframe",
    recommendation: "rec.title", confidence: "rec.confidence", horizon: "rec.horizon",
    entry: "export.entry", target: "rec.target", stop: "rec.stop", rationale: "rec.reasoning",
    strategy: "tab.strategy", notHolding: "strategy.notHolding", holding: "strategy.holding",
    conditions: "strategy.conditions", invalidatedIf: "strategy.invalidatedIf", agents: "export.agents",
    disclaimer: "disclaimer.title", disclaimerBody: "disclaimer.long", page: "export.page",
  };
  const matches = strategy && strategy.analysis_result_id === analysis.analysis_result_id &&
    strategy.label === analysis.recommendation?.label && strategy.confidence === analysis.recommendation?.confidence;
  const exportedAt = new Date().toISOString();
  await mkdir(output, { recursive: true });
  const reports = [];
  for (const language of ["id", "en"]) {
    const input = {
      ticker: analysis.ticker, language, timeframe: analysis.timeframe,
      generatedAt: new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
      }).format(new Date(exportedAt)) + " WIB",
      recommendation: analysis.recommendation, strategy: matches ? strategy : null, agents: analysis.agents ?? {},
      marketData: { status: candles?.length ? "ready" : "unavailable", bars: candles ?? [],
        timeframe: analysis.timeframe, asOf: analysis.recommendation?.latest_data_at ?? analysis.latest_data_at },
      labels: Object.fromEntries(Object.entries(labelKeys).map(([label, key]) => [label, locales[language][key]])),
    };
    const filename = `${analysis.ticker}-analysis-${language}.pdf`;
    const blob = await buildAnalysisPdf(input);
    await writeFile(path.join(output, filename), Buffer.from(await blob.arrayBuffer()));
    reports.push({ filename, bytes: blob.size, language });
  }
  const manifest = {
    ticker: analysis.ticker, timeframe: analysis.timeframe, analysis_result_id: analysis.analysis_result_id,
    analysis_generated_at: snapshot.analysis_generated_at, retrieved_at: snapshot.retrieved_at, exported_at: exportedAt,
    source: "Existing stored analysis; no analysis or forecast generated for this review",
    strategy_matches: Boolean(matches), candles: candles?.length ?? 0, agents: Object.keys(analysis.agents ?? {}), reports,
  };
  await writeFile(path.join(output, `${analysis.ticker}-analysis-review-source.json`), JSON.stringify(manifest, null, 2) + "\n");
  console.log(JSON.stringify(manifest, null, 2));
} finally {
  await server.close();
}
