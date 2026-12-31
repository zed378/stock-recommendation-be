import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Button, Card, Caveat, Empty, ErrorNote, Loading } from "@/components/primitives";
import { DataTableFrame } from "@/components/workspace/DataTableFrame";

const isRatio = (metric: string) =>
  /(ratio|margin|return_on|growth|yield|to_book|to_ebitda|to_revenue|to_sales|beta|_pe$|^pe_)/.test(
    metric,
  );
const isPercentage = (metric: string) => /(return_on|margin|growth|yield)/.test(metric);

export function AssetFundamentalsTab({
  ticker,
  candlesPending = false,
  unregistered = false,
}: {
  ticker: string;
  candlesPending?: boolean;
  unregistered?: boolean;
}) {
  const { t, n, money, date } = useI18n();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["fundamentals", ticker],
    enabled: !candlesPending && !unregistered,
    queryFn: async () => {
      const { data, error } = await api.GET("/assets/{ticker}/fundamentals", {
        params: { path: { ticker } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data ?? [];
    },
  });

  const ingest = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/fundamentals/ingest", {
        params: { path: { ticker } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["fundamentals", ticker] }),
  });

  const fetchButton = (
    <Button variant="ghost" size="sm" busy={ingest.isPending} onClick={() => ingest.mutate()}>
      {t("fundamentals.ingest")}
    </Button>
  );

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

  if (!query.data?.length) {
    return (
      <Card>
        <Empty
          message={t("fundamentals.empty")}
          hint={t("fundamentals.emptyHint")}
          action={fetchButton}
        />
        {ingest.isError && (
          <div className="mt-3">
            <ErrorNote message={(ingest.error as Error).message} />
          </div>
        )}
        {ingest.data?.unsupported && (
          <p className="text-center text-xs text-watch">{ingest.data.note}</p>
        )}
      </Card>
    );
  }

  const hasYtd = query.data.some((row) => row.period_type === "ytd");

  return (
    <Card title={t("fundamentals.title")} action={fetchButton}>
      {ingest.isError && (
        <div className="mb-3">
          <ErrorNote message={(ingest.error as Error).message} />
        </div>
      )}
      <DataTableFrame label={t("fundamentals.title")}>
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-faint">
              <th scope="col" className="pb-2 pr-4 font-medium">{t("fundamentals.metric")}</th>
              <th scope="col" className="pb-2 pr-4 text-right font-medium">{t("fundamentals.value")}</th>
              <th scope="col" className="pb-2 pr-4 font-medium">{t("fundamentals.period")}</th>
              <th scope="col" className="pb-2 pr-4 font-medium">{t("fundamentals.basis")}</th>
              <th scope="col" className="pb-2 font-medium">{t("fundamentals.source")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {query.data.map((row, index) => (
              <tr key={`${row.metric}-${index}`}>
                <td className="py-2 pr-4 text-ink/90">{row.metric.replace(/_/g, " ")}</td>
                <td className="py-2 pr-4 text-right font-mono tnum text-ink">
                  {row.value === null
                    ? <span className="font-sans text-xs text-faint">{t("asset.missingValue")}</span>
                    : isPercentage(row.metric)
                      ? `${n(Number(row.value) * 100, 2)}%`
                      : isRatio(row.metric)
                        ? n(row.value, 2)
                        : money(row.value)}
                </td>
                <td className="py-2 pr-4 text-xs text-muted">{date(row.period)}</td>
                <td className="py-2 pr-4 text-xs text-muted">
                  {t(`fundamentals.basis.${row.period_type}` as MessageKey)}
                </td>
                <td className="py-2 font-mono text-xs text-faint">{row.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableFrame>

      {/* Shown only when it applies so it does not turn into skipped boilerplate. */}
      {hasYtd && <Caveat>{t("fundamentals.basisNote")}</Caveat>}
    </Card>
  );
}
