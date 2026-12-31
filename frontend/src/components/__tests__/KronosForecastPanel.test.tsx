import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import { KronosForecastPanel } from "@/components/KronosForecastPanel";

const mockPost = vi.fn();

vi.mock("@/api/client", () => ({
  api: {
    POST: (...args: unknown[]) => mockPost(...args),
  },
  errorMessage: (error: unknown, fallback: string) =>
    error && typeof error === "object" && "detail" in error
      ? String((error as { detail: unknown }).detail)
      : fallback,
}));

function renderPanel(timeframe: "1d" | "1w" | "1M" = "1d") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <KronosForecastPanel ticker="BBCA" timeframe={timeframe} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const sampleForecast = {
  ticker: "BBCA",
  exchange: "IDX",
  timeframe: "1d",
  model_id: "NeoQuasar/Kronos-base",
  tokenizer_id: "NeoQuasar/Kronos-Tokenizer-base",
  provider: "kronos",
  lookback_bars: 120,
  pred_len: 5,
  last_close: 9150,
  projected_close: 9325,
  projected_return_pct: 1.9126,
  direction_bias: "bullish",
  bars: [
    {
      timestamp: "2026-12-31T00:00:00Z",
      open: 9150,
      high: 9250,
      low: 9100,
      close: 9200,
      volume: 1500000,
    },
  ],
};

beforeEach(() => {
  localStorage.setItem("aidss.locale", "en");
  mockPost.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("KronosForecastPanel", () => {
  it("labels itself as a model forecast with an accessible horizon label and empty state before running", () => {
    renderPanel("1d");

    expect(screen.getByText("Model forecast")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kronos candlestick forecast" })).toBeInTheDocument();
    expect(screen.getByLabelText("Forecast horizon")).toHaveValue("5");
    expect(screen.getByText("No model forecast has been run yet.")).toBeInTheDocument();
  });

  it("shows loading state while forecasting and renders only API-returned inputs and horizon", async () => {
    let resolveRequest!: (value: unknown) => void;
    mockPost.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    renderPanel("1d");
    fireEvent.click(screen.getByRole("button", { name: "Run model forecast" }));

    expect(await screen.findAllByText("Running model forecast…")).toHaveLength(2);
    expect(screen.getByLabelText("Forecast horizon")).toBeDisabled();

    resolveRequest({ data: sampleForecast, response: { status: 200 } });

    expect(await screen.findByText("NeoQuasar/Kronos-base")).toBeInTheDocument();
    const inputsBox = screen.getByText("Model inputs and horizon").parentElement!;
    expect(screen.getByRole("table").parentElement).toHaveAttribute("tabindex", "0");
    expect(within(inputsBox).getByText("NeoQuasar/Kronos-Tokenizer-base")).toBeInTheDocument();
    expect(within(inputsBox).getByText("kronos")).toBeInTheDocument();
    expect(within(inputsBox).getByText("120 bars")).toBeInTheDocument();
    expect(within(inputsBox).getByText("5 bars")).toBeInTheDocument();
    expect(within(inputsBox).getByText("BBCA / IDX")).toBeInTheDocument();
    expect(screen.getByText("Bullish")).toBeInTheDocument();
    expect(screen.getByText("+1.91%")).toBeInTheDocument();

    // Must not display request-only sampling parameters absent from KronosForecastResponse.
    expect(screen.queryByText(/temperature/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/top_p|top-p/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sample count|samples/i)).not.toBeInTheDocument();
  });

  it("warns explicitly when provider is a synthetic test fixture", async () => {
    mockPost.mockResolvedValueOnce({
      data: { ...sampleForecast, provider: "fixture" },
      response: { status: 200 },
    });

    renderPanel("1d");
    fireEvent.click(screen.getByRole("button", { name: "Run model forecast" }));

    expect(
      await screen.findByText(
        "This provider is a synthetic test fixture, not inference from a Kronos model.",
      ),
    ).toBeInTheDocument();
  });

  it("shows an error state with retry when the forecast request fails", async () => {
    mockPost.mockResolvedValueOnce({
      error: { detail: "Kronos dependencies unavailable" },
      response: { status: 503 },
    });
    mockPost.mockResolvedValueOnce({
      data: sampleForecast,
      response: { status: 200 },
    });

    renderPanel("1d");
    fireEvent.click(screen.getByRole("button", { name: "Run model forecast" }));

    expect(await screen.findByText("Kronos dependencies unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText("NeoQuasar/Kronos-base")).toBeInTheDocument();
  });

  it("warns when the displayed forecast timeframe differs from the active timeframe prop", async () => {
    mockPost.mockResolvedValueOnce({
      data: { ...sampleForecast, timeframe: "1d" },
      response: { status: 200 },
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <I18nProvider>
          <KronosForecastPanel ticker="BBCA" timeframe="1d" />
        </I18nProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Run model forecast" }));
    expect(await screen.findByText("NeoQuasar/Kronos-base")).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={qc}>
        <I18nProvider>
          <KronosForecastPanel ticker="BBCA" timeframe="1w" />
        </I18nProvider>
      </QueryClientProvider>,
    );

    expect(
      screen.getByText(
        "The displayed forecast was generated for 1d, while the active timeframe is 1w.",
      ),
    ).toBeInTheDocument();
  });

  it("shows an explicit empty-bars note when the API returns zero bars", async () => {
    mockPost.mockResolvedValueOnce({
      data: { ...sampleForecast, bars: [] },
      response: { status: 200 },
    });

    renderPanel("1d");
    fireEvent.click(screen.getByRole("button", { name: "Run model forecast" }));

    expect(await screen.findByText("The API returned no projected bars.")).toBeInTheDocument();
  });

  it("renders Indonesian copy when locale is id", async () => {
    localStorage.setItem("aidss.locale", "id");
    mockPost.mockResolvedValueOnce({
      data: sampleForecast,
      response: { status: 200 },
    });

    renderPanel("1d");
    expect(screen.getByText("Proyeksi model")).toBeInTheDocument();
    expect(screen.getByLabelText("Horizon proyeksi")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Jalankan proyeksi" }));

    expect(await screen.findByText("Input dan horizon model")).toBeInTheDocument();
    expect(screen.getByText("120 bar")).toBeInTheDocument();
  });
});
