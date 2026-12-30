import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n } from "@/i18n/context";
import { Card, Empty, ErrorNote, Loading } from "@/components/primitives";
import { IndicatorSnapshotView } from "@/components/Indicators";
import type { Timeframe } from "./types";

export function AssetIndicatorsTab({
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
  const query = useQuery({
    queryKey: ["indicators", ticker, timeframe],
    enabled: !candlesPending && !unregistered,
    queryFn: async () => {
      const { data, error } = await api.GET("/assets/{ticker}/indicators", {
        params: { path: { ticker }, query: { timeframe } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
  });

  if (candlesPending) return <Loading />;
  if (unregistered) {
    return (
      <Card>
        <Empty message={t("asset.notAdded", { ticker: ticker.toUpperCase() })} />
      </Card>
    );
  }
  if (query.isLoading) return <Loading />;
  if (query.isError)
    return <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  return (
    <IndicatorSnapshotView
      snapshot={query.data?.snapshot}
      features={query.data?.features}
      provenance={query.data}
    />
  );
}
