import type { jsPDF } from "jspdf";
import type { components } from "@/api/schema";

type Recommendation = Partial<components["schemas"]["RecommendationResponse"]>;

export type PdfCandle = {
  timestamp: string;
  open: string | number | null;
  high: string | number | null;
  low: string | number | null;
  close: string | number | null;
  volume?: string | number | null;
  data_source?: string | null;
};

export type PdfMarketData = {
  status: "ready" | "unavailable";
  timeframe: string;
  bars: readonly PdfCandle[];
  /** Only observations at or before the analysis's recorded price timestamp. */
  asOf?: string | null;
};

export type PdfPalette = {
  ink: string; muted: string; accent: string; border: string;
  paper: string; negative: string; gold: string;
};

export function marketNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

type PlotBar = {
  timestamp: string; time: number; open: number; high: number; low: number;
  close: number; volume: number | null; source: string | null; slot: number;
};

/** Bad observations keep a blank slot; ambiguous duplicate timestamps are omitted. */
export function preparePdfBars(data: PdfMarketData | undefined, timeframe: string) {
  const empty = { bars: [] as PlotBar[], slots: 0, excluded: 0, missingVolume: 0 };
  if (data?.status !== "ready" || data.timeframe !== timeframe || !Array.isArray(data.bars)) return empty;
  const cutoff = data.asOf ? Date.parse(data.asOf) : Infinity;
  if (Number.isNaN(cutoff)) return empty;
  const candidates = data.bars.filter(bar => bar && typeof bar.timestamp === "string")
    .map(bar => ({ bar, time: Date.parse(bar.timestamp) }))
    .filter(({ time }) => Number.isFinite(time) && time <= cutoff)
    .sort((a, b) => a.time - b.time);
  const times = [...new Set(candidates.map(item => item.time))];
  const slots = new Map(times.map((time, index) => [time, index]));
  const counts = new Map<number, number>();
  for (const { time } of candidates) counts.set(time, (counts.get(time) ?? 0) + 1);
  const bars: PlotBar[] = [];
  let missingVolume = 0;
  for (const { bar, time } of candidates) {
    const open = marketNumber(bar.open), high = marketNumber(bar.high);
    const low = marketNumber(bar.low), close = marketNumber(bar.close);
    if (counts.get(time) !== 1 || open === null || high === null || low === null || close === null ||
      low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || high < low) continue;
    const rawVolume = marketNumber(bar.volume);
    const volume = rawVolume !== null && rawVolume >= 0 ? rawVolume : null;
    if (volume === null) missingVolume++;
    bars.push({ timestamp: bar.timestamp, time, open, high, low, close, volume,
      source: typeof bar.data_source === "string" && bar.data_source.trim() ? bar.data_source.trim() : null,
      slot: slots.get(time)! });
  }
  // Bars after the analysis timestamp are deliberately outside this snapshot.
  const invalidTimestamp = data.bars.length - candidates.length - data.bars.filter(bar =>
    bar && Number.isFinite(Date.parse(bar.timestamp)) && Date.parse(bar.timestamp) > cutoff).length;
  return { bars, slots: times.length, excluded: candidates.length - bars.length + invalidTimestamp, missingVolume };
}

const COPY = {
  en: {
    market: "Price and volume", missingChart: "Price chart unavailable",
    missingDetail: "Stored price observations are unavailable for this analysis. The report retains its recorded findings.",
    volume: "Volume", noVolume: "Volume unavailable", source: "Source", observed: "Last observation",
    unavailable: "Unavailable", support: "Support", resistance: "Resistance", target: "Target", stop: "Suggested stop",
    levelNote: "Numbered lines are reference levels, not forecasts. * Outside plotted range.",
    gaps: "Invalid observations are omitted; gaps and missing volume are not filled.",
    components: "Evidence behind the confidence", coverage: "Coverage", agreement: "Agreement", balance: "Evidence balance",
    componentNote: "Recorded calibration components; these are not return probabilities.",
    signals: "Recorded agent signals", bearish: "Bearish", neutral: "Neutral", bullish: "Bullish",
    sufficient: "Sufficient", partial: "Partial", insufficient: "Insufficient",
    signalNote: "Direction is categorical. Bar length does not represent confidence or expected return.",
    noCalibration: "Calibration components were not recorded for this analysis.",
    noFactors: "No factors recorded.", continued: "continued", bullishScenario: "Bullish scenario", bearishScenario: "Bearish scenario",
    reference: "Reference levels", rationale: "Rationale", confidence: "Confidence", recommendation: "Recommendation", horizon: "Horizon",
  },
  id: {
    market: "Harga dan volume", missingChart: "Chart harga tidak tersedia",
    missingDetail: "Data harga tersimpan tidak tersedia untuk analisis ini. Temuan analisis tetap disertakan dalam laporan.",
    volume: "Volume", noVolume: "Volume tidak tersedia", source: "Sumber", observed: "Observasi terakhir",
    unavailable: "Tidak tersedia", support: "Support", resistance: "Resistance", target: "Target", stop: "Usulan stop",
    levelNote: "Garis bernomor adalah level referensi, bukan prediksi. * Di luar rentang chart.",
    gaps: "Observasi tidak valid dihilangkan; celah data dan volume kosong tidak diisi.",
    components: "Bukti di balik confidence", coverage: "Cakupan", agreement: "Keselarasan", balance: "Keseimbangan bukti",
    componentNote: "Komponen kalibrasi tersimpan; bukan probabilitas imbal hasil.",
    signals: "Sinyal agen tersimpan", bearish: "Bearish", neutral: "Netral", bullish: "Bullish",
    sufficient: "Memadai", partial: "Sebagian", insufficient: "Tidak memadai",
    signalNote: "Arah bersifat kategoris. Panjang batang bukan confidence atau estimasi imbal hasil.",
    noCalibration: "Komponen kalibrasi belum tercatat untuk analisis ini.",
    noFactors: "Tidak ada faktor tercatat.", continued: "lanjutan", bullishScenario: "Skenario bullish", bearishScenario: "Skenario bearish",
    reference: "Level referensi", rationale: "Alasan", confidence: "Confidence", recommendation: "Rekomendasi", horizon: "Horizon",
  },
};

export type RecordedSignal = { agent: string; direction: -1 | 0 | 1 | null; sufficiency: string };

export function recordedSignals(recommendation?: Recommendation | null): RecordedSignal[] {
  const signals = recommendation?.confidence_basis?.signals;
  if (!Array.isArray(signals)) return [];
  return signals.flatMap((signal: unknown) => {
    if (!signal || typeof signal !== "object") return [];
    const raw = signal as Record<string, unknown>;
    if (typeof raw.agent !== "string" || !raw.agent.trim()) return [];
    return [{ agent: raw.agent.replace(/_/g, " "),
      direction: raw.direction === -1 || raw.direction === 0 || raw.direction === 1 ? raw.direction : null,
      sufficiency: typeof raw.sufficiency === "string" ? raw.sufficiency : "" }];
  });
}

/** Native PDF paths and text: no canvas capture or raster report content. */
export class PdfVisuals {
  readonly copy;
  readonly doc: jsPDF;
  readonly palette: PdfPalette;
  readonly language: string;
  readonly normalizeText: (value: string) => string;
  readonly left: number;
  readonly width: number;
  constructor(doc: jsPDF, palette: PdfPalette, language: string,
    normalizeText: (value: string) => string, left: number, width: number) {
    this.doc = doc;
    this.palette = palette;
    this.language = language;
    this.normalizeText = normalizeText;
    this.left = left;
    this.width = width;
    this.copy = language === "id" ? COPY.id : COPY.en;
  }

  text(value: string, x: number, y: number, size = 9.5, colour = this.palette.ink,
    bold = false, align: "left" | "center" | "right" = "left") {
    this.doc.setFont("helvetica", bold ? "bold" : "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(colour);
    this.doc.text(this.normalizeText(value), x, y, { align });
  }

  fit(value: string, width: number, size = 9.5): string {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(size);
    let text = this.normalizeText(value).replace(/\s+/g, " ").trim();
    if (this.doc.getTextWidth(text) <= width) return text;
    while (text && this.doc.getTextWidth(text + "...") > width) text = text.slice(0, -1);
    return text + "...";
  }

  lines(value: string, width: number, size = 9.5): string[] {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(size);
    return this.doc.splitTextToSize(this.normalizeText(value), width) as string[];
  }

  box(x: number, y: number, width: number, height: number, fill = this.palette.paper) {
    this.doc.setFillColor(fill);
    this.doc.setDrawColor(this.palette.border);
    this.doc.setLineWidth(0.5);
    this.doc.roundedRect(x, y, width, height, 4, 4, "FD");
  }

  number(value: number): string {
    return new Intl.NumberFormat(this.language === "id" ? "id-ID" : "en-US",
      value !== 0 && (Math.abs(value) < 0.000001 || Math.abs(value) >= 1e12)
        ? { notation: "scientific", maximumSignificantDigits: 4 }
        : { maximumFractionDigits: value < 1 ? 8 : 2 }).format(value);
  }

  date(value: string, withTime = false): string {
    return new Intl.DateTimeFormat(this.language === "id" ? "id-ID" : "en-GB", {
      timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
    }).format(new Date(value)) + (withTime ? " WIB" : "");
  }

  summary(y: number, recommendation?: Recommendation | null): number {
    if (!recommendation) return y;
    const gap = 8;
    const widths = [this.width * 0.44, this.width * 0.28 - gap, this.width * 0.28 - gap];
    const confidence = typeof recommendation.confidence === "number" &&
      Number.isFinite(recommendation.confidence) && recommendation.confidence >= 0 && recommendation.confidence <= 100
      ? recommendation.confidence : null;
    const values = [recommendation.label?.replace(/_/g, " ").toUpperCase() || this.copy.unavailable,
      confidence === null ? this.copy.unavailable : this.number(confidence) + "%",
      recommendation.horizon || this.copy.unavailable];
    const labels = [this.copy.recommendation, this.copy.confidence, this.copy.horizon];
    let x = this.left;
    for (let index = 0; index < widths.length; index++) {
      this.box(x, y, widths[index], 70, index === 0 ? this.palette.ink : this.palette.paper);
      const colour = index === 0 ? this.palette.paper : this.palette.ink;
      this.text(labels[index].toUpperCase(), x + 12, y + 18, 8, index === 0 ? this.palette.paper : this.palette.muted);
      this.text(this.fit(values[index], widths[index] - 28, 14), x + 12, y + 43, 14, colour, true);
      if (index === 1 && confidence !== null) {
        this.doc.setDrawColor(this.palette.border);
        this.doc.setLineWidth(3);
        this.doc.line(x + 12, y + 56, x + widths[index] - 12, y + 56);
        if (confidence > 0) {
          this.doc.setDrawColor(this.palette.accent);
          this.doc.line(x + 12, y + 56, x + 12 + (widths[index] - 24) * confidence / 100, y + 56);
        }
      }
      x += widths[index] + gap;
    }
    return y + 86;
  }

  market(y: number, data: PdfMarketData | undefined, timeframe: string, recommendation?: Recommendation | null): number {
    const { doc, copy: c, palette: p, left, width } = this;
    const prepared = preparePdfBars(data, timeframe);
    if (!prepared.bars.length) {
      this.box(left, y, width, 88);
      this.text(c.missingChart, left + 14, y + 23, 12, p.ink, true);
      this.lines(c.missingDetail, width - 36).forEach((line, index) => this.text(line, left + 14, y + 44 + index * 14, 9.5, p.muted));
      return y + 104;
    }
    const { bars, slots } = prepared;
    this.box(left, y, width, 368);
    this.text(c.market, left + 14, y + 22, 12, p.ink, true);
    this.text(this.fit(timeframe + "  /  " + this.date(bars[0].timestamp) + " - " + this.date(bars.at(-1)!.timestamp), width - 30), left + 14, y + 39, 9.5, p.muted);
    const plotX = left + 16, plotWidth = width - 88, plotY = y + 57, plotHeight = 132;
    const minimum = Math.min(...bars.map(bar => bar.low)), maximum = Math.max(...bars.map(bar => bar.high));
    // Work in ratios so finite but extreme prices cannot overflow the plot scale.
    const span = Math.max(1 - minimum / maximum, 0.025);
    const lowRatio = Math.max(0, minimum / maximum - span * 0.12);
    const highRatio = Math.min(1 + span * 0.12, Number.MAX_VALUE / maximum);
    const low = lowRatio * maximum, high = highRatio * maximum;
    const priceY = (value: number) => plotY + (highRatio - value / maximum) / (highRatio - lowRatio) * plotHeight;
    const timeX = (slot: number) => plotX + (slot + 0.5) / slots * plotWidth;
    for (let tick = 0; tick <= 4; tick++) {
      const value = (highRatio - (highRatio - lowRatio) * tick / 4) * maximum, py = plotY + plotHeight * tick / 4;
      doc.setDrawColor(p.border); doc.setLineWidth(0.4);
      doc.line(plotX, py, plotX + plotWidth, py);
      this.text(this.fit(this.number(value), 58, 8.5), plotX + plotWidth + 8, py + 3, 8.5, p.muted);
    }
    const candleWidth = Math.max(0.6, Math.min(6, plotWidth / slots * 0.65));
    for (const bar of bars) {
      const x = timeX(bar.slot), colour = bar.close >= bar.open ? p.accent : p.negative;
      doc.setDrawColor(colour); doc.setFillColor(colour); doc.setLineWidth(0.6);
      doc.line(x, priceY(bar.high), x, priceY(bar.low));
      const top = priceY(Math.max(bar.open, bar.close));
      doc.rect(x - candleWidth / 2, top, candleWidth, Math.max(0.6, Math.abs(priceY(bar.close) - priceY(bar.open))), "F");
    }
    const levelDefinitions = [
      [c.support, recommendation?.support_level, p.accent], [c.resistance, recommendation?.resistance_level, p.negative],
      [c.target, recommendation?.target_price, p.gold], [c.stop, recommendation?.suggested_stop, p.muted],
    ] as const;
    const levels = levelDefinitions.flatMap(([label, raw, colour]) => {
      const value = marketNumber(raw);
      return value !== null && value > 0 ? [{ label, value, colour }] : [];
    });
    // Numbered keys in a separate legend avoid colliding price-line captions.
    levels.forEach((level, index) => {
      const inRange = level.value >= low && level.value <= high;
      if (inRange) {
        doc.setDrawColor(level.colour); doc.setLineWidth(0.6);
        doc.setLineDashPattern([3 + index, 3], 0);
        doc.line(plotX, priceY(level.value), plotX + plotWidth, priceY(level.value));
        doc.setLineDashPattern([], 0);
      }
      const colX = left + 14 + index % 2 * ((width - 28) / 2), rowY = y + 272 + Math.floor(index / 2) * 17;
      this.text(this.fit("[" + (index + 1) + "] " + level.label + ": " + this.number(level.value) + (inRange ? "" : " *"), (width - 40) / 2), colX, rowY, 9.5, level.colour);
    });
    // Put keys at distinct x positions: even identical target/resistance prices are legible.
    levels.forEach((level, index) => {
      if (level.value >= low && level.value <= high) {
        const x = plotX + 8 + index * 24;
        doc.setFillColor(p.paper); doc.rect(x - 2, priceY(level.value) - 7, 18, 11, "F");
        this.text("[" + (index + 1) + "]", x, priceY(level.value) + 1, 8, level.colour, true);
      }
    });
    this.text(c.volume, plotX, y + 206, 8.5, p.muted);
    const volumeY = y + 216, volumeHeight = 28;
    const volumes = bars.flatMap(bar => bar.volume === null ? [] : [bar.volume]);
    const maxVolume = Math.max(0, ...volumes);
    if (!volumes.length) this.text(c.noVolume, plotX + plotWidth / 2, volumeY + 16, 9.5, p.muted, false, "center");
    else {
      for (const bar of bars) {
        if (bar.volume === null) continue;
        doc.setFillColor(bar.close >= bar.open ? p.accent : p.negative);
        const h = maxVolume > 0 ? bar.volume / maxVolume * volumeHeight : 0;
        if (h > 0) doc.rect(timeX(bar.slot) - candleWidth / 2, volumeY + volumeHeight - h, candleWidth, h, "F");
      }
      this.text(this.fit(this.number(maxVolume), 58, 8), plotX + plotWidth + 8, volumeY + 10, 8, p.muted);
    }
    doc.setDrawColor(p.border); doc.setLineWidth(0.4);
    doc.line(plotX, volumeY + volumeHeight, plotX + plotWidth, volumeY + volumeHeight);
    const firstDate = this.date(bars[0].timestamp), lastDate = this.date(bars.at(-1)!.timestamp);
    this.text(firstDate, plotX, y + 258, 8, p.muted);
    if (bars.length > 1) this.text(lastDate, plotX + plotWidth, y + 258, 8, p.muted, false, "right");
    const sources = [...new Set(bars.map(bar => bar.source ?? c.unavailable))].join(", ");
    this.text(this.fit(c.source + ": " + sources, width - 30), left + 14, y + 312, 9.5, p.muted);
    this.text(this.fit(c.observed + ": " + this.date(bars.at(-1)!.timestamp, true), width - 30), left + 14, y + 327, 9.5, p.muted);
    const note = c.levelNote + (prepared.excluded || prepared.missingVolume ? " " + c.gaps : "");
    this.lines(note, width - 32, 8.5).forEach((line, index) => this.text(line, left + 14, y + 345 + index * 11, 8.5, p.muted));
    return y + 384;
  }

  components(y: number, recommendation?: Recommendation | null): number {
    const raw = recommendation?.confidence_basis?.components;
    const components = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const keys = ["coverage", "agreement", "balance"] as const;
    const cardWidth = (this.width - 16) / 3;
    for (let index = 0; index < keys.length; index++) {
      const x = this.left + index * (cardWidth + 8), key = keys[index], rawValue = components[key];
      const value = typeof rawValue === "number" && Number.isFinite(rawValue) && rawValue >= 0 && rawValue <= 1 ? rawValue : null;
      this.box(x, y, cardWidth, 76);
      this.text(this.fit(this.copy[key], cardWidth - 28, 9), x + 12, y + 19, 9, this.palette.muted);
      this.text(value === null ? this.copy.unavailable : this.number(value * 100) + "%", x + 12, y + 42, value === null ? 10 : 16, this.palette.ink, true);
      this.doc.setFillColor(this.palette.border); this.doc.rect(x + 12, y + 57, cardWidth - 24, 3, "F");
      if (value !== null && value > 0) {
        this.doc.setFillColor(this.palette.accent); this.doc.rect(x + 12, y + 57, (cardWidth - 24) * value, 3, "F");
      }
    }
    return y + 92;
  }

  signals(y: number, signals: RecordedSignal[]): number {
    const { doc, palette: p, copy: c, left, width } = this;
    const height = 68 + signals.length * 42;
    this.box(left, y, width, height);
    const axisLeft = left + width * 0.41, axisRight = left + width * 0.68, center = (axisLeft + axisRight) / 2;
    this.text(c.bearish, axisLeft, y + 20, 8.5, p.negative, false, "center");
    this.text(c.neutral, center, y + 20, 8.5, p.muted, false, "center");
    this.text(c.bullish, axisRight, y + 20, 8.5, p.accent, false, "center");
    signals.forEach((signal, index) => {
      const rowY = y + 45 + index * 42;
      this.text(this.fit(signal.agent, width * 0.35 - 20, 9), left + 12, rowY + 3, 9, p.ink, true);
      doc.setDrawColor(p.border); doc.setLineWidth(1);
      doc.line(axisLeft, rowY, axisRight, rowY);
      doc.line(center, rowY - 5, center, rowY + 5);
      const colour = signal.direction === 1 ? p.accent : signal.direction === -1 ? p.negative : p.muted;
      const direction = signal.direction === 1 ? c.bullish : signal.direction === -1 ? c.bearish : signal.direction === 0 ? c.neutral : c.unavailable;
      if (signal.direction !== null) {
        const x = center + signal.direction * (axisRight - center);
        doc.setDrawColor(colour); doc.setLineWidth(4);
        if (signal.direction !== 0) doc.line(center, rowY, x, rowY);
        doc.setFillColor(colour); doc.circle(x, rowY, 3, "F");
      }
      const sufficiency = signal.sufficiency === "sufficient" ? c.sufficient : signal.sufficiency === "partial" ? c.partial : signal.sufficiency === "insufficient" ? c.insufficient : c.unavailable;
      this.text(this.fit(direction, width * 0.27 - 16, 9), left + width * 0.73, rowY - 2, 9, colour, true);
      this.text(this.fit(sufficiency, width * 0.27 - 16, 8.5), left + width * 0.73, rowY + 11, 8.5, p.muted);
    });
    this.lines(c.signalNote, width - 28, 8).forEach((line, index) => this.text(line, left + 12, y + height - 22 + index * 10, 8, p.muted));
    return y + height + 16;
  }
}
