import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { Freshness } from "@/components/Freshness";
import { PortfolioAnalysis } from "@/components/portfolio/PortfolioAnalysis";
import { Simulation } from "@/components/portfolio/Simulation";
import { amountChanged, figure } from "@/components/portfolio/figures";
import { useI18n } from "@/i18n/context";
import {
  Button,
  Card,
  Empty,
  ErrorNote,
  Field,
  inputClass,
  Loading,
} from "@/components/primitives";

export function Portfolio() {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();

  const [ticker, setTicker] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const portfolio = useQuery({
    queryKey: ["portfolio"],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/portfolio", { signal });
      if (error || !data) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
  });

  const holdings = portfolio.isSuccess ? portfolio.data.holdings : [];
  // A late response for an earlier allocation must never describe the edited holdings.
  const snapshot = JSON.stringify(holdings.map((h) => [h.id, h.updated_at, h.quantity, h.average_price]));
  const analysisKey = ["portfolio", "analysis", snapshot];
  const analysis = useQuery({
    queryKey: analysisKey,
    enabled: holdings.length > 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/portfolio/analysis", { signal });
      if (error || !data) throw new Error(errorMessage(error, t("portfolio.readError")));
      return data;
    },
  });

  const analyse = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/portfolio/analysis");
      if (error || !data) throw new Error(errorMessage(error, t("analysis.failed")));
      return data;
    },
  });

  const addHolding = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/portfolio/holdings", {
        body: {
          ticker: ticker.trim().toUpperCase(),
          exchange: "IDX",
          quantity,
          average_price: price,
          input_method: "manual",
        },
      });
      if (error || !data) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: async (data) => {
      await queryClient.cancelQueries({ queryKey: ["portfolio"], exact: true });
      setTicker("");
      setQuantity("");
      setPrice("");
      setFormError(null);
      analyse.reset();
      queryClient.setQueryData(["portfolio"], data);
    },
    onError: (caught: Error) => setFormError(caught.message),
  });

  const removeHolding = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.DELETE("/portfolio/holdings/{holding_id}", {
        params: { path: { holding_id: id } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
    },
    onSuccess: () => {
      analyse.reset();
      return queryClient.invalidateQueries({ queryKey: ["portfolio"], exact: true });
    },
  });

  const valuations = new Map(analysis.data?.holdings?.map((item) => [item.ticker, item]));
  // Another tab can edit a position between the two independent reads.
  const changed = analysis.data && (valuations.size !== holdings.length || holdings.some((holding) => {
    const valuation = valuations.get(holding.ticker);
    return !valuation || amountChanged(holding.quantity, valuation.quantity)
      || amountChanged(holding.average_price, valuation.average_price);
  }));
  const saving = addHolding.isPending || removeHolding.isPending;
  const stale = analysis.data && !changed
    && (analysis.isRefetching || analysis.isError || analyse.isError || analyse.isPending);

  return (
    <div
      className="space-y-6 wrap-anywhere [&_input]:border-muted [&_input:focus]:ring-2 [&_input:focus]:ring-rise
        [&_button:enabled:hover]:text-ink [&_button:active]:underline [&_[role=alert]_p]:text-fall"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-lg font-semibold text-ink">{t("portfolio.title")}</h1>
        {holdings.length > 0 && (
          <Button
            busy={analyse.isPending}
            disabled={changed || analysis.isFetching || portfolio.isFetching || saving}
            onClick={() => analyse.mutate(undefined, {
              onSuccess: (data) => queryClient.setQueryData(analysisKey, data),
            })}
          >
            {analyse.isPending ? t("portfolio.analysing") : t("portfolio.analyse")}
          </Button>
        )}
      </div>

      <p className="rounded-md border border-line bg-raised px-3 py-2 text-xs text-muted">
        {t("portfolio.manualOnly")}
      </p>

      <Card title={t("portfolio.addHolding")}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (ticker.trim() && quantity && price && !saving) addHolding.mutate();
          }}
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <Field label={t("portfolio.ticker")}>
              <input
                className={`${inputClass} font-mono uppercase`}
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                required
              />
            </Field>
          </div>
          <div>
            <Field label={t("portfolio.quantity")}>
              <input
                className={`${inputClass} font-mono tnum`}
                type="number"
                step="any"
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </Field>
          </div>
          <div>
            <Field label={t("portfolio.avgPrice")}>
              <input
                className={`${inputClass} font-mono tnum`}
                type="number"
                step="any"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </Field>
          </div>
          <Button type="submit" busy={addHolding.isPending} disabled={removeHolding.isPending}>
            {t("portfolio.addHolding")}
          </Button>
        </form>
        {formError && (
          <div className="mt-3" role="alert">
            <ErrorNote message={formError} />
          </div>
        )}
      </Card>

      {stale && <p role="status" className="text-sm text-watch">{t("portfolio.stale")}</p>}
      <Card title={t("portfolio.holdings")}>
        {portfolio.isPending || portfolio.isFetching ? (
          <Loading />
        ) : portfolio.isError ? (
          <div role="alert">
            <ErrorNote message={portfolio.error.message} onRetry={() => portfolio.refetch()} />
          </div>
        ) : changed ? (
          <div role="alert">
            <ErrorNote
              message={t("portfolio.holdingsChanged")}
              onRetry={() => queryClient.invalidateQueries({ queryKey: ["portfolio"] })}
            />
          </div>
        ) : !holdings.length ? (
          <Empty message={t("portfolio.empty")} hint={t("portfolio.emptyHint")} />
        ) : (
          <>
            <table aria-label={t("portfolio.holdings")} className="w-full text-sm max-sm:block">
              <thead className="max-sm:sr-only">
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="pb-2 pr-4 font-medium">{t("portfolio.ticker")}</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    {t("portfolio.quantity")}
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">
                    {t("portfolio.avgPrice")}
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-right font-medium">{t("portfolio.value")}</th>
                  <th scope="col" className="pb-2"><span className="sr-only">{t("portfolio.remove")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line max-sm:block">
                {holdings.map((holding) => {
                  const valuation = valuations.get(holding.ticker);
                  const atCost = valuation?.valued_at_cost === true || valuation?.last_price === null;
                  return (
                    <tr
                      key={holding.id}
                      className="max-sm:grid max-sm:grid-cols-2 max-sm:items-center max-sm:gap-2 max-sm:py-3"
                    >
                      <th scope="row" className="text-left sm:py-2.5 sm:pr-4">
                        <Link
                          to={`/assets/${holding.ticker}`}
                          className="inline-flex min-h-11 min-w-11 items-center font-mono font-medium text-ink
                            hover:text-rise focus-visible:outline-2 focus-visible:outline-rise"
                        >
                          {holding.ticker}
                        </Link>
                      </th>
                      <HoldingValue label={t("portfolio.quantity")}>
                        {figure(i18n, holding.quantity, "quantity") ?? t("portfolio.noValue")}
                      </HoldingValue>
                      <HoldingValue label={t("portfolio.avgPrice")}>
                        {figure(i18n, holding.average_price, "money") ?? t("portfolio.noValue")}
                        <Freshness holding={holding} />
                      </HoldingValue>
                      <HoldingValue label={t("portfolio.value")}>
                        {figure(i18n, valuation?.market_value, "money") ??
                          (analysis.isPending ? t("common.loading") : t("portfolio.noValue"))}
                        {atCost && (
                          <span className="block font-sans text-xs text-watch">
                            {t("portfolio.unpriced")}. {t("portfolio.atCost")}
                          </span>
                        )}
                        {valuation && <Freshness data={atCost ? null : valuation} />}
                      </HoldingValue>
                      <td className="text-right sm:py-2.5 max-sm:col-start-2 max-sm:row-start-1">
                        <Button
                          aria-label={t("portfolio.removeTicker", { ticker: holding.ticker })}
                          className="whitespace-nowrap text-fall!"
                          variant="danger"
                          size="sm"
                          disabled={saving}
                          busy={removeHolding.isPending && removeHolding.variables === holding.id}
                          onClick={() => removeHolding.mutate(holding.id)}
                        >
                          {t("portfolio.remove")}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {removeHolding.isError && <div role="alert"><ErrorNote message={removeHolding.error.message} /></div>}
          </>
        )}
      </Card>

      {holdings.length > 0 && !portfolio.isFetching && !changed && (
        <>
          {analysis.isPending && <div role="status"><Loading label={t("portfolio.loading")} /></div>}
          {analysis.isError && (
            <div role="alert">
              <ErrorNote message={analysis.error.message} onRetry={() => analysis.refetch()} />
            </div>
          )}
          {analyse.isError && <div role="alert"><ErrorNote message={analyse.error.message} /></div>}
          {analysis.data && <PortfolioAnalysis data={analysis.data} />}
          <Simulation key={snapshot} holdings={holdings} analysedAt={analysis.dataUpdatedAt} />
        </>
      )}
    </div>
  );
}

function HoldingValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className="text-right sm:py-2.5 sm:pr-4 max-sm:col-span-2 max-sm:flex max-sm:justify-between max-sm:gap-3">
      <span aria-hidden className="shrink-0 text-left text-muted sm:hidden">{label}</span>
      <div className="min-w-0 font-mono tnum [&>span]:justify-end">{children}</div>
    </td>
  );
}
