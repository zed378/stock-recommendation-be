import { useI18n } from "@/i18n/context";
import { Card, Caveat, Empty, Loading } from "@/components/primitives";
import { KronosForecastPanel } from "@/components/KronosForecastPanel";
import type { Timeframe } from "./types";

export function AssetForecastTab({
  ticker,
  timeframe,
  candlesPending = false,
  unregistered = false,
}: {
  ticker: string;
  timeframe: Timeframe;
  candlesPending?: boolean;
  unregistered?: boolean;
}) {
  const { t } = useI18n();

  if (candlesPending) return <Loading />;
  if (unregistered) {
    return (
      <Card>
        <Empty message={t("asset.notAdded", { ticker: ticker.toUpperCase() })} />
      </Card>
    );
  }

  return (
    <div className="asset-research__stack">
      <Caveat>{t("forecast.disclaimer", { timeframe })}</Caveat>
      <KronosForecastPanel ticker={ticker} timeframe={timeframe} />
    </div>
  );
}
