import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Freshness } from "@/components/Freshness";
import { isMarketValue } from "@/components/market/values";
import {
  Button,
  Card,
  Caveat,
  Empty,
  ErrorNote,
  Loading,
  Stat,
} from "@/components/primitives";
import type { components } from "@/api/schema";

type TradingDecision = components["schemas"]["TradingDecisionResponse"];

function outcomeTone(label: string | null | undefined, settled: boolean): string {
  if (!settled) return "border-watch/30 bg-watch/5 text-watch";
  if (label === "aligned") return "border-rise/30 bg-rise/5 text-rise";
  if (label === "diverged") return "border-fall/30 bg-fall/5 text-fall";
  return "border-line bg-surface text-muted";
}

export function AssetDecisionsTab({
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
  const [settleNotice, setSettleNotice] = useState<string | null>(null);

  const query = useQuery({
    // Shares the cache key with TradingAgentsPanel so both reuse one request.
    queryKey: ["trading-decisions", ticker],
    enabled: !candlesPending && !unregistered,
    queryFn: async () => {
      const { data, error } = await api.GET("/assets/{ticker}/decisions", {
        params: { path: { ticker } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return (data ?? []) as TradingDecision[];
    },
  });

  const settle = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/assets/{ticker}/decisions/settle", {
        params: { path: { ticker } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return (data ?? []) as TradingDecision[];
    },
    onSuccess: (rows) => {
      if (rows.length === 0) {
        setSettleNotice(t("decisions.settledNone"));
      } else if (rows.length === 1) {
        setSettleNotice(t("decisions.settledOne"));
      } else {
        setSettleNotice(t("decisions.settledCount", { count: rows.length }));
      }
      queryClient.invalidateQueries({ queryKey: ["trading-decisions", ticker] });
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
  if (query.isError) {
    return (
      <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />
    );
  }

  const rows = query.data ?? [];
  if (!rows.length) {
    return (
      <Card>
        <Empty message={t("decisions.empty")} hint={t("decisions.emptyHint")} />
      </Card>
    );
  }

  const pendingCount = rows.filter((row) => !row.settled_at).length;

  const ratingText = (rating: string) => {
    const key = `rec.label.${rating}` as MessageKey;
    const translated = t(key);
    return translated === key ? rating.replace(/_/g, " ") : translated;
  };

  const outcomeText = (row: TradingDecision) => {
    if (!row.settled_at) return t("decisions.status.pending");
    if (!row.outcome_label) return t("decisions.status.settled");
    const key = `decisions.outcome.${row.outcome_label}` as MessageKey;
    const translated = t(key);
    return translated === key ? row.outcome_label : translated;
  };

  return (
    <Card
      title={t("decisions.title")}
      action={
        pendingCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            busy={settle.isPending}
            onClick={() => {
              setSettleNotice(null);
              settle.mutate();
            }}
          >
            {settle.isPending ? t("decisions.settling") : t("decisions.settle")}
          </Button>
        ) : undefined
      }
    >
      <Caveat>{t("decisions.confidenceNote")}</Caveat>

      {settle.isError && (
        <div className="mt-3">
          <ErrorNote message={(settle.error as Error).message} />
        </div>
      )}

      {settleNotice && (
        <p className="mt-3 rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">
          {settleNotice}
        </p>
      )}

      <ul className="mt-4 divide-y divide-line">
        {rows.map((row) => {
          const settled = Boolean(row.settled_at);
          const hasEntry = isMarketValue(row.entry_price);
          const hasSettledPrice = isMarketValue(row.settled_price);
          const hasReturn =
            row.realized_return_pct !== null &&
            row.realized_return_pct !== undefined &&
            Number.isFinite(row.realized_return_pct);
          const hasConfidence =
            typeof row.confidence === "number" && Number.isFinite(row.confidence);

          return (
            <li key={row.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">
                    {ratingText(row.final_rating)}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-xs ${outcomeTone(
                      row.outcome_label,
                      settled,
                    )}`}
                  >
                    {outcomeText(row)}
                  </span>
                </div>
                <span className="text-xs text-faint">
                  {date(row.trade_date)}
                  {row.settled_at ? ` (${t("decisions.settledOn")}: ${date(row.settled_at)})` : ""}
                </span>
              </div>

              <Freshness label="freshness.priceData" />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                <Stat
                  label={t("rec.confidence")}
                  value={hasConfidence ? n(row.confidence, 1) : t("asset.missingValue")}
                />
                <Stat
                  label={t("decisions.entryPrice")}
                  value={hasEntry ? money(row.entry_price) : t("decisions.entryMissing")}
                  mono={hasEntry}
                />
                <Stat
                  label={t("decisions.settledPrice")}
                  value={
                    settled
                      ? hasSettledPrice
                        ? money(row.settled_price)
                        : t("rec.missingField")
                      : t("decisions.pendingSettlement")
                  }
                  mono={settled && hasSettledPrice}
                />
                <Stat
                  label={t("decisions.realizedReturn")}
                  value={
                    hasReturn
                      ? `${row.realized_return_pct! >= 0 ? "+" : ""}${n(
                          row.realized_return_pct,
                          2,
                        )}%`
                      : settled
                        ? t("asset.missingValue")
                        : t("decisions.pendingSettlement")
                  }
                  tone={
                    !hasReturn
                      ? "neutral"
                      : row.realized_return_pct! > 0
                        ? "rise"
                        : row.realized_return_pct! < 0
                          ? "fall"
                          : "neutral"
                  }
                  mono={hasReturn}
                />
              </dl>

              {!settled && !hasEntry && (
                <p className="text-xs text-watch">{t("decisions.cannotSettleNoEntry")}</p>
              )}

              <p className="text-sm leading-relaxed text-ink/90">{row.portfolio_decision}</p>

              {row.reflection_lesson && (
                <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs leading-relaxed text-muted">
                  <span className="font-medium text-ink">{t("decisions.lesson")}: </span>
                  {row.reflection_lesson}
                </div>
              )}

              <details className="rounded-md border border-line bg-surface/50 px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise">
                  {t("decisions.details")}
                </summary>
                <div className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
                  <div>
                    <p className="font-medium text-ink">{t("decisions.investmentPlan")}</p>
                    <p className="mt-0.5">{row.investment_plan}</p>
                  </div>
                  <div>
                    <p className="font-medium text-ink">{t("decisions.traderProposal")}</p>
                    <p className="mt-0.5">{row.trader_proposal}</p>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
