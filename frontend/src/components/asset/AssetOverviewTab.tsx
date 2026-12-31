import { Button, Empty, ErrorNote, Loading } from "@/components/primitives";
import { PriceChart } from "@/components/PriceChart";
import { Strategy } from "@/components/Strategy";
import { EvidenceChart } from "@/components/EvidenceChart";
import type { components } from "@/api/schema";
import { useI18n } from "@/i18n/context";
import { ChartFrame } from "@/components/workspace/ChartFrame";

type Candle = components["schemas"]["CandleResponse"];

export function AssetPriceCard({
  ticker,
  candles,
  isLoading,
  isError,
  error,
  unregistered,
  isIngesting,
  onRetry,
  onIngest,
}: {
  ticker: string;
  candles: Candle[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  unregistered: boolean;
  isIngesting: boolean;
  onRetry: () => void;
  onIngest: () => void;
}) {
  const { t } = useI18n();

  return (
    <ChartFrame
      title={t("asset.priceChart")}
      meta={<span className="font-mono">{ticker.toUpperCase()}</span>}
    >
      {isLoading ? (
        <Loading />
      ) : unregistered ? (
        // The banner above already says how to add the issuer; repeating a failing retry here is a dead end.
        <Empty message={t("asset.notAdded", { ticker: ticker.toUpperCase() })} />
      ) : isError ? (
        <ErrorNote message={error?.message ?? t("common.error")} onRetry={onRetry} />
      ) : !candles?.length ? (
        <Empty
          message={t("asset.noCandles")}
          hint={t("asset.noCandlesHint")}
          action={
            <Button busy={isIngesting} onClick={onIngest}>
              {t("asset.ingest")}
            </Button>
          }
        />
      ) : (
        <PriceChart candles={candles} />
      )}
    </ChartFrame>
  );
}

export function AssetStrategySection({ ticker }: { ticker: string }) {
  return (
    <div className="asset-research__stack">
      <Strategy ticker={ticker} />
      <EvidenceChart ticker={ticker} />
    </div>
  );
}

export function AssetOverviewTab({
  ticker,
  candles,
  isLoading,
  isError,
  error,
  unregistered,
  isIngesting,
  onRetry,
  onIngest,
}: {
  ticker: string;
  candles: Candle[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  unregistered: boolean;
  isIngesting: boolean;
  onRetry: () => void;
  onIngest: () => void;
}) {
  return (
    <div className="asset-research__stack">
      <AssetPriceCard
        ticker={ticker}
        candles={candles}
        isLoading={isLoading}
        isError={isError}
        error={error}
        unregistered={unregistered}
        isIngesting={isIngesting}
        onRetry={onRetry}
        onIngest={onIngest}
      />
      {/* Strategy sits with the evidence chart on Overview so it stays reachable without extra navigation. */}
      {!isLoading && !unregistered && <AssetStrategySection ticker={ticker} />}
    </div>
  );
}
