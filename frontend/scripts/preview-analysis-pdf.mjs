/** Offline, explicitly synthetic fixtures rendered by the production PDF builder. */
import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const outputFlag = process.argv.indexOf("--output");
const output = outputFlag >= 0 ? path.resolve(process.argv[outputFlag + 1]) : path.resolve(root, "../output/pdf");
const server = await createServer({ root, configFile: path.join(root, "vite.config.ts"), server: { middlewareMode: true } });
try {
  const { buildAnalysisPdf } = await server.ssrLoadModule("/src/export/analysisPdf.ts");
  const bars = [];
  for (let day = 0; bars.length < 60; day++) {
    const timestamp = new Date(Date.UTC(2026, 9, 1 + day, 9));
    if ([0, 6].includes(timestamp.getUTCDay())) continue;
    const i = bars.length;
    const open = Math.round(9000 + i * 18 + Math.sin(i * 0.47) * 170);
    const close = Math.round(open + Math.sin(i * 0.8) * 80 + 24);
    bars.push({ timestamp: timestamp.toISOString(), open: String(open), high: String(Math.max(open, close) + 85),
      low: String(Math.min(open, close) - 75), close: String(close),
      volume: String(Math.round(800000 + (1 + Math.sin(i * 0.58)) * 450000)), data_source: "SYNTHETIC FIXTURE" });
  }
  const labels = {
    title: "AI Analysis - Synthetic preview", generated: "Exported", timeframe: "Timeframe", recommendation: "Recommendation",
    confidence: "Confidence", horizon: "Horizon", entry: "Support", target: "Target", stop: "Suggested stop", rationale: "Rationale",
    strategy: "Position strategy", notHolding: "Not holding", holding: "Holding", conditions: "Conditions",
    invalidatedIf: "Invalidated if", agents: "Agent findings", disclaimer: "Disclaimer", page: "Page",
    disclaimerBody: "SYNTHETIC PREVIEW ONLY. All prices, signals, confidence values and prose in this file are artificial formatting fixtures. They are not observations, investment recommendations or evidence of performance. AIDSS provides decision support. The owner remains responsible for every investment decision.",
  };
  const recommendation = {
    label: "watchlist", confidence: 68, horizon: "medium", language: "en", support_level: "9400", resistance_level: "10200",
    target_price: "10200", target_price_method: "Synthetic reference resistance; a chart-layout fixture only.",
    suggested_stop: "9150", suggested_stop_method: "Synthetic reference support; no order is created.",
    latest_data_at: bars.at(-1).timestamp, data_source: "SYNTHETIC FIXTURE",
    reasoning: "SYNTHETIC PREVIEW. The example combines a constructive price structure with uneven participation. Price and volume are shown together so readers can assess the context before reading the supporting and conflicting evidence.",
    supporting_factors: ["Synthetic closes remain above the earlier consolidation area.", "The synthetic sequence has progressively higher swing lows.", "Two recorded example signals lean bullish."],
    conflicting_factors: ["Synthetic volume does not expand consistently with price.", "The example news signal is bearish.", "Macro evidence is insufficient in this formatting fixture."],
    risk_factors: ["Every number in this preview is synthetic. It must not be used for an investment decision."],
    bullish_scenario: "Synthetic scenario: a close above reference resistance accompanied by stronger participation.",
    bearish_scenario: "Synthetic scenario: a loss of reference support with expanding downside volume.",
    confidence_basis: { explanation: "Synthetic calibration example: confidence is supported by coverage, agreement and evidence balance. It is not a probability of profit.",
      components: { coverage: 0.9, agreement: 0.67, balance: 0.7 }, signals: [
        { agent: "technical_analyzer", direction: 1, sufficiency: "sufficient" },
        { agent: "fundamental_analyzer", direction: 1, sufficiency: "partial" },
        { agent: "news_analyzer", direction: -1, sufficiency: "sufficient" },
        { agent: "macro_analyzer", direction: 0, sufficiency: "insufficient" },
      ] },
    translations: { id: { fields: { reasoning: "PRATINJAU SINTETIS. Contoh ini menggabungkan struktur harga yang menguat dengan partisipasi yang belum merata. Harga dan volume ditampilkan bersama agar konteksnya mudah diperiksa.",
      supporting_factors: ["Penutupan sintetis bertahan di atas area konsolidasi sebelumnya.", "Urutan harga sintetis mencatat titik rendah yang meningkat."],
      conflicting_factors: ["Volume sintetis belum menguat secara konsisten.", "Sinyal berita contoh berlawanan arah."],
      risk_factors: ["Semua angka adalah data sintetis untuk memeriksa tata letak, bukan keputusan investasi."],
      bullish_scenario: "Skenario sintetis: penutupan di atas resistance dengan partisipasi lebih kuat.",
      bearish_scenario: "Skenario sintetis: support tidak bertahan dan volume penurunan meningkat.",
    } } },
  };
  const guidance = { stance: "wait_for_level", rationale: "Synthetic guidance: wait for the stated confirmation rather than infer a trade from this chart.",
    conditions: ["A synthetic closing observation meets the recorded reference condition."],
    invalidated_if: ["Synthetic price closes below reference support.", "The underlying evidence becomes unavailable."],
    reference_levels: { support: "9400", resistance: "10200" } };
  const base = { ticker: "DEMO - SYNTHETIC", language: "en", timeframe: "1d", generatedAt: "31 Dec 2026, 23:00 WIB", labels,
    marketData: { status: "ready", timeframe: "1d", bars, asOf: bars.at(-1).timestamp }, recommendation,
    strategy: { not_holding: guidance, holding: { ...guidance, stance: "maintain", rationale: "Synthetic holding view: re-evaluate if the recorded invalidation conditions occur." } },
    agents: {
      technical_analyzer: { summary: "SYNTHETIC: price structure improves while the newest advance has mixed participation.", signals: ["Higher synthetic swing lows.", "Mixed synthetic volume confirmation."], watch_items: ["The reference resistance and the next completed bar."] },
      fundamental_analyzer: { summary: "SYNTHETIC: fundamental evidence is partial in this layout fixture.", notes: ["No real issuer fundamentals are represented."] },
      news_analyzer: { summary: "SYNTHETIC: the example news signal conflicts with the technical direction.", risk_factors: ["No real news article is represented."] },
    },
  };
  const variants = {
    en: base,
    id: { ...base, language: "id", labels: { ...labels, title: "Analisis AI - Pratinjau sintetis", generated: "Diekspor", timeframe: "Timeframe",
      recommendation: "Rekomendasi", horizon: "Horizon", entry: "Support", target: "Target", stop: "Usulan stop", rationale: "Alasan",
      strategy: "Strategi posisi", notHolding: "Belum memiliki", holding: "Sudah memiliki", conditions: "Kondisi", invalidatedIf: "Tidak berlaku jika",
      agents: "Temuan agen", disclaimer: "Pernyataan", page: "Halaman",
      disclaimerBody: "HANYA PRATINJAU SINTETIS. Seluruh harga, sinyal, confidence dan penjelasan pada dokumen ini merupakan data buatan untuk memeriksa tata letak. Dokumen ini bukan rekomendasi investasi atau bukti kinerja. AIDSS menyediakan dukungan keputusan; pemilik tetap bertanggung jawab atas setiap keputusan investasi.",
    } },
    unavailable: { ...base, marketData: { status: "unavailable", timeframe: "1d", bars: [] },
      recommendation: { ...recommendation, confidence_basis: { components: {}, signals: [] } }, strategy: null },
    stress: { ...base, marketData: { ...base.marketData, bars: bars.map((bar, index) => index % 17 === 0 ? { ...bar, close: null } : index % 13 === 0 ? { ...bar, volume: null } : bar) },
      recommendation: { ...recommendation,
        supporting_factors: Array.from({ length: 28 }, (_, index) => "SYNTHETIC SUPPORT " + index + ": " + "Recorded formatting evidence. ".repeat(4)),
        conflicting_factors: Array.from({ length: 39 }, (_, index) => "SYNTHETIC COUNTER " + index + ": " + "Opposing formatting evidence. ".repeat(4)),
        confidence_basis: { ...recommendation.confidence_basis, signals: Array.from({ length: 30 }, (_, index) => ({ agent: "synthetic_agent_" + index,
          direction: index % 3 - 1, sufficiency: index % 5 ? "sufficient" : "insufficient" })) },
      },
      agents: Object.fromEntries(Array.from({ length: 9 }, (_, index) => ["synthetic_agent_" + index,
        { summary: "SYNTHETIC LONG EVIDENCE. ".repeat(75), notes: ["https://example.invalid/" + "synthetic-source-".repeat(35)] }])),
    },
  };
  await mkdir(output, { recursive: true });
  const manifest = [];
  for (const [name, input] of Object.entries(variants)) {
    const blob = await buildAnalysisPdf(input);
    const filename = "aidss-analysis-visual-synthetic-" + name + ".pdf";
    await writeFile(path.join(output, filename), Buffer.from(await blob.arrayBuffer()));
    manifest.push({ filename, bytes: blob.size, synthetic: true });
  }
  console.log(JSON.stringify(manifest, null, 2));
} finally {
  await server.close();
}
