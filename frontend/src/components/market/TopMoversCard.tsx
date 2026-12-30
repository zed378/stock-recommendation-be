import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { Empty, tickerLinkHitArea } from "@/components/primitives";
import { DirectionValue, MissingValue } from "./DirectionValue";
import {
  formatCompactCount,
  formatSignedMoney,
  formatSignedPct,
  moverDirection,
  type MarketMover,
  type MarketMovers,
  type OverviewCoverage,
  type SessionCompleteness,
} from "./format";
import { ViewMeta } from "./ViewMeta";

type MoverTab = "gainers" | "losers" | "by_value" | "by_volume";

const MOVER_TABS: MoverTab[] = ["gainers", "losers", "by_value", "by_volume"];

export function TopMoversCard({
  sessionDate,
  completeness,
  movers,
}: {
  sessionDate: string | null;
  completeness: SessionCompleteness;
  movers: MarketMovers;
}) {
  const { t, n, money, locale } = useI18n();
  const titleId = useId();
  const idPrefix = useId();
  const [active, setActive] = useState<MoverTab>("gainers");
  const buttonRefs = useRef<Partial<Record<MoverTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    buttonRefs.current[active]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active]);

  const tabId = (tab: MoverTab) => `${idPrefix}-tab-${tab}`;
  const panelId = (tab: MoverTab) => `${idPrefix}-panel-${tab}`;

  const moveTo = (index: number) => {
    const target = MOVER_TABS[(index + MOVER_TABS.length) % MOVER_TABS.length];
    if (!target) return;
    setActive(target);
    buttonRefs.current[target]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveTo(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveTo(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveTo(MOVER_TABS.length - 1);
    }
  };

  const activeConfig: { rows: MarketMover[]; coverage: OverviewCoverage } = (() => {
    switch (active) {
      case "gainers":
        return { rows: movers.gainers ?? [], coverage: movers.price_change_coverage };
      case "losers":
        return { rows: movers.losers ?? [], coverage: movers.price_change_coverage };
      case "by_value":
        return { rows: movers.by_value ?? [], coverage: movers.value_coverage };
      case "by_volume":
        return { rows: movers.by_volume ?? [], coverage: movers.volume_coverage };
    }
  })();

  const renderChange = (row: MarketMover) => {
    const dir = moverDirection(row);
    const formattedChange = formatSignedMoney(row.change, dir, money);
    return (
      <DirectionValue
        direction={dir}
        value={formattedChange}
        missingLabel={t("market.missing.change")}
      />
    );
  };

  const renderChangePct = (row: MarketMover) => {
    const dir = moverDirection(row);
    const formattedPct = formatSignedPct(row.change_pct, dir, n);
    return (
      <DirectionValue
        direction={dir}
        value={formattedPct}
        missingLabel={t("market.missing.change")}
      />
    );
  };

  const renderValue = (row: MarketMover) =>
    row.value !== null && row.value !== undefined ? (
      <span className="font-mono tnum text-ink">{money(row.value)}</span>
    ) : (
      <MissingValue reason={t("market.missing.value")} />
    );

  const renderVolume = (row: MarketMover) => {
    const formatted = formatCompactCount(row.volume, locale, n);
    return formatted !== null ? (
      <span className="font-mono tnum text-ink">{formatted}</span>
    ) : (
      <MissingValue reason={t("market.missing.volume")} />
    );
  };

  return (
    <section
      aria-labelledby={titleId}
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-sm font-medium text-ink">
          {t("market.movers.title")}
        </h2>
        <p className="text-xs text-faint">
          {t("market.movers.showing", { limit: movers.limit })}
        </p>
      </div>

      <div
        role="tablist"
        aria-label={t("market.movers.tabsLabel")}
        className="mb-3 flex gap-1 overflow-x-auto overscroll-x-contain border-b border-line"
      >
        {MOVER_TABS.map((tab, index) => {
          const selected = active === tab;
          return (
            <button
              key={tab}
              ref={(node) => {
                buttonRefs.current[tab] = node;
              }}
              id={tabId(tab)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId(tab)}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(tab)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition-colors sm:py-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rise ${
                selected
                  ? "border-rise text-ink"
                  : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t(`market.movers.tab.${tab}`)}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId(active)} aria-labelledby={tabId(active)}>
        <ViewMeta
          sessionDate={sessionDate}
          completeness={completeness}
          coverage={activeConfig.coverage}
        />

        {activeConfig.rows.length === 0 ? (
          <Empty message={t("market.movers.empty")} />
        ) : (
          <>
            <ul className="divide-y divide-line md:hidden">
              {activeConfig.rows.map((row) => (
                <li key={row.ticker} className="space-y-2 py-3 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/assets/${encodeURIComponent(row.ticker)}`}
                        className={`font-mono text-sm font-semibold text-ink hover:text-rise ${tickerLinkHitArea}`}
                      >
                        {row.ticker}
                      </Link>
                      {row.name && (
                        <p className="mt-0.5 truncate text-xs text-muted">{row.name}</p>
                      )}
                      <p className="text-xs text-faint">
                        {row.sector ?? t("market.missing.sector")}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">{renderChangePct(row)}</div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div>
                      <dt className="text-faint">{t("market.col.close")}</dt>
                      <dd className="mt-0.5 font-mono tnum text-ink">
                        {row.close !== null && row.close !== undefined ? (
                          money(row.close)
                        ) : (
                          <MissingValue reason={t("market.missing.close")} />
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t("market.col.previousClose")}</dt>
                      <dd className="mt-0.5 font-mono tnum text-muted">
                        {row.previous_close !== null && row.previous_close !== undefined ? (
                          money(row.previous_close)
                        ) : (
                          <MissingValue reason={t("market.missing.previousClose")} />
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t("market.col.change")}</dt>
                      <dd className="mt-0.5">{renderChange(row)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t("market.col.value")}</dt>
                      <dd className="mt-0.5">{renderValue(row)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t("market.col.volume")}</dt>
                      <dd className="mt-0.5">{renderVolume(row)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-faint">
                    <th className="pb-2 pr-4 font-medium">{t("market.col.ticker")}</th>
                    <th className="pb-2 pr-4 text-right font-medium">{t("market.col.close")}</th>
                    <th className="pb-2 pr-4 text-right font-medium">{t("market.col.previousClose")}</th>
                    <th className="pb-2 pr-4 text-right font-medium">{t("market.col.change")}</th>
                    <th className="pb-2 pr-4 text-right font-medium">{t("market.col.changePct")}</th>
                    <th className="pb-2 pr-4 text-right font-medium">{t("market.col.value")}</th>
                    <th className="pb-2 text-right font-medium">{t("market.col.volume")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activeConfig.rows.map((row) => (
                    <tr key={row.ticker}>
                      <td className="py-2.5 pr-4 align-top">
                        <Link
                          to={`/assets/${encodeURIComponent(row.ticker)}`}
                          className="font-mono font-medium text-ink hover:text-rise"
                        >
                          {row.ticker}
                        </Link>
                        {row.name && (
                          <div className="max-w-56 truncate text-xs text-muted">{row.name}</div>
                        )}
                        <div className="text-xs text-faint">
                          {row.sector ?? t("market.missing.sector")}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-right align-top font-mono tnum text-ink">
                        {row.close !== null && row.close !== undefined ? (
                          money(row.close)
                        ) : (
                          <MissingValue reason={t("market.missing.close")} />
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-right align-top font-mono tnum text-muted">
                        {row.previous_close !== null && row.previous_close !== undefined ? (
                          money(row.previous_close)
                        ) : (
                          <MissingValue reason={t("market.missing.previousClose")} />
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-right align-top">{renderChange(row)}</td>
                      <td className="py-2.5 pr-4 text-right align-top">{renderChangePct(row)}</td>
                      <td className="py-2.5 pr-4 text-right align-top">{renderValue(row)}</td>
                      <td className="py-2.5 text-right align-top">{renderVolume(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
