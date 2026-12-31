import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Card, Empty, ErrorNote, Loading } from "@/components/primitives";

export function AssetNewsTab({
  ticker,
  candlesPending = false,
  unregistered = false,
}: {
  ticker: string;
  candlesPending?: boolean;
  unregistered?: boolean;
}) {
  const { t, dateTime } = useI18n();
  const query = useQuery({
    queryKey: ["news", ticker],
    enabled: !candlesPending && !unregistered,
    queryFn: async () => {
      const { data, error } = await api.GET("/assets/{ticker}/news", {
        params: { path: { ticker }, query: { limit: 30 } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return (data ?? []) as Record<string, unknown>[];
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
  if (!query.data?.length)
    return (
      <Card>
        <Empty message={t("news.empty")} hint={t("news.emptyHint")} />
      </Card>
    );

  return (
    <Card>
      <ul className="research-news divide-y divide-line">
        {query.data.map((item, index) => {
          const others = ((item.tickers as string[]) ?? []).filter((code) => code !== ticker);
          const matched = item.matched_on as { method: string; text: string } | null;
          const url = String(item.source_url ?? "");
          return (
            <li key={index} className="py-4 first:pt-0 last:pb-0">
              <div className="research-news__heading">
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="research-news__headline text-sm text-ink/90 hover:text-rise max-sm:min-h-11 max-sm:min-w-11"
                  >
                    {String(item.headline ?? "")}
                  </a>
                ) : (
                  <p className="research-news__headline text-sm text-ink/90">{String(item.headline ?? "")}</p>
                )}
                <time dateTime={String(item.published_at ?? "")} className="text-xs text-muted">
                  {dateTime(String(item.published_at ?? ""))}
                </time>
              </div>

              {item.summary ? (
                <p className="research-news__summary mt-1 text-xs leading-relaxed text-muted">
                  {String(item.summary)}
                </p>
              ) : null}

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono text-xs text-muted wrap-anywhere">{String(item.source ?? "")}</span>

                {matched && (
                  <span className="text-xs text-faint" title={matched.text}>
                    {t(`news.matched.${matched.method}` as MessageKey)}
                  </span>
                )}

                {others.length > 0 && (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-faint">
                    {t("news.alsoAbout")}
                    {others.slice(0, 6).map((code) => (
                      <Link
                        key={code}
                        to={`/assets/${code}`}
                        className="rounded font-mono text-xs text-muted hover:text-rise max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
                      >
                        {code}
                      </Link>
                    ))}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
