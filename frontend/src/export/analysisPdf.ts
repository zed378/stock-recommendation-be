import type { components } from "@/api/schema";
import reportLogo from "@/assets/brand-report.png?inline";
import brandTokens from "@/design-system/tokens.css?raw";
import { PdfVisuals, preparePdfBars, recordedSignals, type PdfMarketData } from "./analysisPdfVisuals";

/**
 * The analysis as a PDF, built in the browser.
 *
 * Client-side on purpose. Rendering a document is per-reader work with no
 * shared result to cache, so putting it on the server buys nothing and costs a
 * request that has to hold open while a layout engine runs - the same shape of
 * mistake that made the analysis itself time out behind a proxy.
 *
 * Written as text rather than captured as an image. A screenshot of the page
 * would be simpler and would produce a file nobody can search, copy a figure
 * out of, or read with a screen reader, at several times the size.
 *
 * `jspdf` is imported dynamically by the caller so it lands in its own chunk:
 * it is around a third of the main bundle, and most sessions never export
 * anything.
 */

type Recommendation = components["schemas"]["RecommendationResponse"];
type Strategy = components["schemas"]["StrategyResponse"];

export type ExportInput = {
  ticker: string;
  /**
   * Which rendering to print.
   *
   * A document is read away from the screen that made it, often by somebody
   * else, so the language is chosen at export rather than inherited from
   * whatever the interface happened to be showing. Where a payload has no
   * rendering in the chosen language its original prose is printed instead -
   * a half-translated document with silent gaps would be worse than one
   * plainly in the other language.
   */
  language: string;
  timeframe: string;
  generatedAt: string;
  marketData?: PdfMarketData;
  recommendation?: Recommendation | null;
  strategy?: Strategy | null;
  agents: Record<string, Record<string, unknown>>;
  /** Rendered in the reader's current language, so the file matches the screen. */
  labels: PdfLabels;
};

export type PdfLabels = {
  title: string;
  generated: string;
  timeframe: string;
  recommendation: string;
  confidence: string;
  horizon: string;
  entry: string;
  target: string;
  stop: string;
  rationale: string;
  strategy: string;
  notHolding: string;
  holding: string;
  conditions: string;
  invalidatedIf: string;
  agents: string;
  disclaimer: string;
  disclaimerBody: string;
  page: string;
};

const MARGIN = 48;
const LINE = 15;

function brandColour(name: string): string {
  const value = brandTokens.match(new RegExp("--color-" + name + ":\\s*(#[0-9a-fA-F]{6})\\b"))?.[1];
  if (!value) throw new Error("Missing PDF brand colour token: " + name);
  return value;
}

/** Keys carrying prose worth printing, in the order a reader wants them. */
const PROSE_ORDER = [
  "summary",
  "reasoning",
  "thesis",
  "rationale",
  "assessment",
  "interpretation",
  "notes",
  "agreements",
  "disagreements",
  "supporting_signals",
  "supporting_factors",
  "signals",
  "conflicting_factors",
  "risk_factors",
  "watch_items",
  "bullish_scenario",
  "bearish_scenario",
  "regime",
  "key_drivers",
  "sector_note",
  "level_commentary",
  "conflicting_signals",
  "valuation_note",
  "growth_note",
  "balance_sheet_note",
  "concerns",
  "key_themes",
  "notable_events",
  "notable_posts",
  "mood_label",
  "key_arguments",
  "counter_points",
  "invalidation_conditions",
  "position_sizing_note",
  "risk_posture",
  "evaluation",
  "risk_arguments",
  "recommended_adjustments",
  "investment_plan",
  "bull_case_summary",
  "bear_case_summary",
  "key_catalysts",
  "key_risks",
  "decision_summary",
  "key_conditions",
  "risk_adjusted_rationale",
  "lessons_applied",
];

/** The stance vocabulary of Section 20, written out.
 *
 * Mapped rather than printed raw. `entry_candidate` is a value, not a phrase,
 * and the naming rule that keeps it from reading as "buy" only holds if the
 * document spells it the same careful way the screen does. */
const STANCE_LABELS: Record<string, string> = {
  entry_candidate: "Entry candidate",
  add_candidate: "Add candidate",
  wait_for_level: "Wait for level",
  no_basis_to_enter: "No basis to enter",
  maintain: "Maintain",
  reduce_candidate: "Reduce candidate",
  exit_candidate: "Exit candidate",
  avoid: "Avoid",
};

function stanceLabel(stance: string): string {
  return STANCE_LABELS[stance] ?? label(stance);
}

function label(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

type Translatable = {
  language?: string;
  translations?: Record<string, { fields?: Record<string, unknown> } | undefined>;
  [key: string]: unknown;
};

/**
 * One payload, in the requested language.
 *
 * The stored rendering covers prose only - labels, prices, confidence and
 * model names are carried across untouched, because a translated stance label
 * is a value absent from the enum and a translated price is not a number.
 * Overlaying the rendered fields onto the original is what keeps both true.
 */
function inLanguage<T extends Translatable>(payload: T | null | undefined, language: string): T {
  if (!payload) return {} as T;
  const rendered = payload.translations?.[language]?.fields;
  if (!rendered || payload.language === language) return payload;
  return { ...payload, ...rendered };
}

function asLines(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      const lines = asLines(entry);
      return lines.length ? [`• ${lines.join(" ")}`] : [];
    });
  }
  if (typeof value === "object") return [];
  const text = String(value).trim();
  return text ? [text] : [];
}

/** Helvetica's PDF encoding cannot safely measure arbitrary Unicode glyphs. */
function pdfText(value: string): string {
  const replacements: Record<string, string> = {
    "≥": ">=", "≤": "<=", "≠": "!=", "≈": "~", "→": "->", "←": "<-", "↔": "<->",
    "↑": "up", "↓": "down", "−": "-", "–": "-", "—": "-", "‑": "-", "‐": "-",
    "×": "x", "÷": "/", "•": "-", "…": "...", "‘": "'", "’": "'", "“": '"', "”": '"',
    "α": "alpha", "β": "beta", "Δ": "Delta", "σ": "sigma", "ρ": "rho", "μ": "mu",
  };
  return value.normalize("NFKC")
    .replace(/[≥≤≠≈→←↔↑↓−–—‑‐×÷•…‘’“”αβΔσρμ]/gu, character => replacements[character])
    .replace(/\u00ad/gu, "")
    .replace(/\t/g, "    ");
}

export async function buildAnalysisPdf(input: ExportInput): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true, putOnlyUsedFonts: true });
  const L = input.labels;
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const usable = width - MARGIN * 2;
  const contentTop = 118;
  const contentBottom = height - 92;
  const ink = brandColour("forest");
  const bodyInk = ink;
  const muted = brandColour("muted-light");
  const teal = brandColour("teal-ink");
  const rule = brandColour("border-light");
  const reportType = input.language === "id" ? "LAPORAN RISET" : "RESEARCH REPORT";
  const visuals = new PdfVisuals(doc, {
    ink, muted, accent: teal, border: rule, paper: brandColour("ivory"),
    negative: brandColour("negative-ink"), gold: brandColour("champagne-ink"),
  }, input.language, pdfText, MARGIN, usable);
  const V = visuals.copy;
  let y = contentTop;
  let sectionNumber = 0;

  doc.setProperties({
    title: input.ticker + " | " + L.title + " | AIDSS",
    author: "AIDSS",
    subject: "AI Investment Decision Support - " + reportType,
    creator: "AIDSS",
  });
  doc.setLanguage(input.language === "id" ? "id" : "en-US");

  const newPage = () => {
    doc.addPage();
    y = contentTop;
  };
  const breakIfNeeded = (needed = LINE) => {
    if (y + needed > contentBottom) newPage();
  };
  const font = (size: number, style: "normal" | "bold" = "normal", colour = bodyInk) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(colour);
  };
  const fitLine = (value: string, maxWidth: number) => {
    const normalized = pdfText(value).replace(/\s+/g, " ").trim();
    if (doc.getTextWidth(normalized) <= maxWidth) return normalized;
    let clipped = normalized;
    while (clipped && doc.getTextWidth(clipped + "...") > maxWidth) clipped = clipped.slice(0, -1);
    return clipped + "...";
  };

  const write = (value: string, size: number, style: "normal" | "bold" = "normal", followingLines = 2) => {
    const fontSize = Math.max(size, 9.5);
    const lineHeight = fontSize * 1.5;
    font(fontSize, style, style === "bold" ? ink : bodyInk);
    const paragraphs = pdfText(value).replace(/\r\n?/g, "\n").split("\n");
    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) {
        y += fontSize * 0.65;
        continue;
      }
      const isBullet = /^\s*-\s+/.test(paragraph);
      const indent = isBullet ? 12 : 0;
      const content = isBullet ? paragraph.replace(/^\s*-\s+/, "") : paragraph;
      // Leave a small optical gutter for differences between the PDF core-font metrics
      // and the glyph bounds reported by readers, especially on unbroken source URLs.
      const lines = doc.splitTextToSize(content, usable - indent - 8) as string[];
      if (lines.length > 1) breakIfNeeded(lineHeight * 2);
      // Keep a heading with the start of the evidence it describes.
      if (style === "bold") {
        breakIfNeeded(Math.min(lines.length * lineHeight + LINE * followingLines, contentBottom - contentTop));
      }
      for (let index = 0; index < lines.length; index++) {
        breakIfNeeded(lines.length - index === 2 ? lineHeight * 2 : lineHeight);
        if (isBullet && index === 0) doc.text("-", MARGIN, y);
        doc.text(lines[index], MARGIN + indent, y);
        y += lineHeight;
      }
    }
  };

  const heading = (value: string, followingLines = 4) => {
    font(12, "bold", ink);
    const lines = doc.splitTextToSize(pdfText(value), usable - 40) as string[];
    breakIfNeeded(14 + lines.length * 18 + 28 + LINE * followingLines);
    y += 14;
    sectionNumber++;
    font(9, "bold", teal);
    doc.text(String(sectionNumber).padStart(2, "0"), MARGIN, y);
    font(12, "bold", ink);
    for (const line of lines) {
      breakIfNeeded(18);
      doc.text(line, MARGIN + 32, y);
      y += 18;
    }
    doc.setDrawColor(rule);
    doc.setLineWidth(0.6);
    doc.line(MARGIN, y - 6, width - MARGIN, y - 6);
    y += 14;
  };

  const field = (name: string, value: string) => {
    if (value) write(name + ": " + value, 10);
  };

  // Each column continues independently; a long opposing view is never truncated
  // to match the shorter one. Backgrounds stay inside each page's content band.
  const panels = (groups: { title: string; lines: string[]; colour: string }[]) => {
    const gap = 12;
    const columnWidth = (usable - gap * (groups.length - 1)) / groups.length;
    const lineHeight = 14.25;
    const columns = groups.map(group => ({ ...group, offset: 0,
      wrapped: (group.lines.length ? group.lines : [V.noFactors])
        .flatMap(line => visuals.lines(line, columnWidth - 36)),
    }));
    while (columns.some(column => column.offset < column.wrapped.length)) {
      breakIfNeeded(112);
      const capacity = Math.max(1, Math.floor((contentBottom - y - 62) / lineHeight));
      const count = Math.min(capacity, Math.max(...columns.map(column => column.wrapped.length - column.offset)));
      const panelHeight = 46 + count * lineHeight;
      columns.forEach((column, index) => {
        const x = MARGIN + index * (columnWidth + gap);
        visuals.box(x, y, columnWidth, panelHeight);
        doc.setFillColor(column.colour);
        doc.rect(x, y + 4, 3, panelHeight - 8, "F");
        visuals.text(column.title + (column.offset ? " (" + V.continued + ")" : ""), x + 14, y + 22, 9.5, column.colour, true);
        column.wrapped.slice(column.offset, column.offset + count).forEach((line, lineIndex) => {
          visuals.text(line, x + 14, y + 42 + lineIndex * lineHeight);
        });
        column.offset += count;
      });
      y += panelHeight + 14;
    }
  };

  // The first page introduces the document; repeating identity bands are drawn last.
  write(input.ticker.toUpperCase(), 10, "bold");
  y += 17;
  write(L.title, 24, "bold");
  y += 8;

  const panelTop = y;
  const panelPadding = 14;
  const metadataGap = 22;
  const dateWidth = usable * 0.7 - panelPadding - metadataGap;
  const timeframeWidth = usable * 0.3 - panelPadding;
  font(9.5);
  const dateLines = doc.splitTextToSize(pdfText(input.generatedAt), dateWidth) as string[];
  const timeframeLines = doc.splitTextToSize(pdfText(input.timeframe), timeframeWidth) as string[];
  const panelHeight = 35 + Math.max(dateLines.length, timeframeLines.length) * 14;
  breakIfNeeded(panelHeight + 20);
  const panelY = y === panelTop ? panelTop : y;
  doc.setFillColor(brandColour("ivory"));
  doc.roundedRect(MARGIN, panelY, usable, panelHeight, 4, 4, "F");
  font(7.5, "bold", muted);
  doc.text(fitLine(L.generated.toUpperCase(), dateWidth), MARGIN + panelPadding, panelY + 17);
  doc.text(fitLine(L.timeframe.toUpperCase(), timeframeWidth), MARGIN + usable * 0.7, panelY + 17);
  font(9.5);
  for (let index = 0; index < dateLines.length; index++) {
    doc.text(dateLines[index], MARGIN + panelPadding, panelY + 34 + index * 14);
  }
  for (let index = 0; index < timeframeLines.length; index++) {
    doc.text(timeframeLines[index], MARGIN + usable * 0.7, panelY + 34 + index * 14);
  }
  y = panelY + panelHeight + 14;

  // Visual cards accompany the complete recorded detail below; export never
  // summarizes the source prose or caps its page count.
  breakIfNeeded(input.recommendation ? 86 : 0);
  y = visuals.summary(y, input.recommendation);
  breakIfNeeded(preparePdfBars(input.marketData, input.timeframe).bars.length ? 384 : 104);
  y = visuals.market(y, input.marketData, input.timeframe, input.recommendation);

  // --- recommendation -------------------------------------------------------
  if (input.recommendation) {
    const r = inLanguage(input.recommendation as Translatable, input.language) as
      typeof input.recommendation;
    heading(L.recommendation);
    write(String(r.label ?? "").toUpperCase().replace(/_/g, " "), 14, "bold");
    field(L.confidence, r.confidence === null || r.confidence === undefined ? "" : `${r.confidence}`);
    field(L.horizon, String(r.horizon ?? ""));
    field(L.entry, r.support_level ? String(r.support_level) : "");
    field(V.resistance, r.resistance_level ? String(r.resistance_level) : "");
    // The method travels with the price. A target with no stated basis is the
    // kind of number a reader treats as more certain than it is.
    field(
      L.target,
      [r.target_price, r.target_price_method].filter(Boolean).join(" — "),
    );
    field(
      L.stop,
      [r.suggested_stop, r.suggested_stop_method].filter(Boolean).join(" — "),
    );
    if (r.reasoning) {
      y += 4;
      write(L.rationale, 10, "bold");
      write(String(r.reasoning), 10);
    }
    if (asLines(r.supporting_factors).length || asLines(r.conflicting_factors).length) {
      y += 8;
      panels([
        { title: input.language === "id" ? "Faktor pendukung" : "Supporting factors", lines: asLines(r.supporting_factors), colour: teal },
        { title: input.language === "id" ? "Faktor yang bertentangan" : "Conflicting factors", lines: asLines(r.conflicting_factors), colour: visuals.palette.negative },
      ]);
    }
    if (asLines(r.risk_factors).length) panels([
      { title: input.language === "id" ? "Risiko" : "Risk factors", lines: asLines(r.risk_factors), colour: visuals.palette.gold },
    ]);
    if (r.bullish_scenario || r.bearish_scenario) panels([
      { title: V.bullishScenario, lines: asLines(r.bullish_scenario), colour: teal },
      { title: V.bearishScenario, lines: asLines(r.bearish_scenario), colour: visuals.palette.negative },
    ]);
    if (r.confidence_basis && Object.keys(r.confidence_basis).length) {
      heading(V.components, 7);
      breakIfNeeded(120);
      y = visuals.components(y, r);
      write(V.componentNote, 9.5);
      if (typeof r.confidence_basis.explanation === "string") write(r.confidence_basis.explanation, 9.5);
      const signals = recordedSignals(r);
      if (signals.length) {
        heading(V.signals, 8);
        for (let offset = 0; offset < signals.length;) {
          breakIfNeeded(68 + 42 + 16);
          const count = Math.min(8, Math.floor((contentBottom - y - 84) / 42), signals.length - offset);
          y = visuals.signals(y, signals.slice(offset, offset + count));
          offset += count;
        }
      }
    }
  }

  // --- strategy, both sides -------------------------------------------------
  //
  // Both are printed whatever the reader holds, for the same reason the screen
  // shows both: an asset worth keeping but not worth buying today is a real
  // and common situation, and a document showing only one side hides exactly
  // that asymmetry. A PDF is also read by people other than whoever exported
  // it, and their positions are not the same.
  if (input.strategy) {
    heading(L.strategy, 9);
    const strategy = input.strategy as unknown as Translatable;
    for (const [side, guidance] of [
      [L.notHolding, inLanguage(strategy.not_holding as Translatable, input.language)],
      [L.holding, inLanguage(strategy.holding as Translatable, input.language)],
    ] as [string, Record<string, unknown>][]) {
      if (!guidance) continue;
      breakIfNeeded(118);
      visuals.box(MARGIN, y, usable, 34);
      visuals.text(side, MARGIN + 14, y + 22, 11, teal, true);
      y += 50;
      // The stance, then what it rests on. Never the other way round: a list
      // of conditions read before the stance they qualify is a list of
      // unattached facts.
      write(stanceLabel(String(guidance.stance ?? "")), 10, "bold");
      if (guidance.rationale) write(String(guidance.rationale), 10);

      for (const [name, values] of [
        [L.conditions, guidance.conditions],
        // Never omitted, even when empty. A stance with no stated way to be
        // wrong is the kind people hold longest, and Section 20 requires every
        // one of them to say what would invalidate it.
        [L.invalidatedIf, guidance.invalidated_if],
      ] as const) {
        const lines = asLines(values);
        if (!lines.length) continue;
        y += 2;
        write(name, 9, "bold");
        for (const line of lines) write(line, 9);
      }

      const levels = Object.entries(
        (guidance.reference_levels as Record<string, string>) ?? {},
      );
      if (levels.length) {
        y += 2;
        write(levels.map(([key, value]) => `${label(key)}: ${value}`).join("    "), 9);
      }
      y += 8;
    }
  } else if (input.recommendation) {
    heading(L.strategy);
    write(input.language === "id"
      ? "Strategi yang cocok dengan analisis ini belum tersedia. Panduan posisi tidak digabungkan dari hasil analisis lain."
      : "A matching strategy is unavailable. Position guidance from a different analysis is not included.", 10);
  }

  // --- what each agent found -------------------------------------------------
  const agentNames = Object.keys(input.agents);
  if (agentNames.length) {
    heading(L.agents, 9);
    for (const name of agentNames) {
      const payload = inLanguage(input.agents[name] as Translatable, input.language);
      breakIfNeeded(112);
      visuals.box(MARGIN, y, usable, 32);
      visuals.text(label(name), MARGIN + 14, y + 21, 11, teal, true);
      y += 48;
      let wrote = false;
      for (const key of PROSE_ORDER) {
        const lines = asLines(payload[key]);
        if (!lines.length) continue;
        wrote = true;
        write(label(key), 9, "bold");
        for (const line of lines) write(line, 9);
      }
      if (!wrote) write("—", 9);
      y += 6;
    }
  }

  // The disclaimer stays with the exported evidence on a separate branded page.
  newPage();
  heading(L.disclaimer);
  write(L.disclaimerBody, 9.5);

  // Draw the identity bands after pagination, so every page has a correct total.
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.addImage(reportLogo, "PNG", MARGIN, 28, 112, 32, "aidss-brand", "FAST");
    font(6.8, "normal", muted);
    doc.text("AI INVESTMENT DECISION SUPPORT", MARGIN, 73);
    font(8, "bold", teal);
    doc.text(reportType, width - MARGIN, 41, { align: "right" });
    font(8.5, "normal", muted);
    doc.text(fitLine(input.ticker + " / " + input.timeframe, 210), width - MARGIN, 58, { align: "right" });
    doc.setDrawColor(rule);
    doc.setLineWidth(0.7);
    doc.line(MARGIN, 86, width - MARGIN, 86);

    doc.line(MARGIN, height - 63, width - MARGIN, height - 63);
    doc.addImage(reportLogo, "PNG", MARGIN, height - 48, 52.5, 15, "aidss-brand", "FAST");
    font(7, "normal", muted);
    doc.text("AI Investment Decision Support", MARGIN + 66, height - 38);
    doc.text(fitLine(L.generated + ": " + input.generatedAt, usable * 0.7), MARGIN, height - 22);
    font(8, "bold", ink);
    doc.text(pdfText(L.page) + " " + page + " / " + pages, width - MARGIN, height - 38, { align: "right" });
    font(7, "normal", muted);
    doc.text(fitLine(input.ticker + " / " + input.timeframe, usable * 0.25), width - MARGIN, height - 22, { align: "right" });
  }

  return doc.output("blob");
}

/** Triggers the download. Kept apart so the builder stays testable. */
export function downloadPdf(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Revoked on the next tick rather than immediately: Safari has not started
  // reading the blob by the time click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
