import { useId } from "react";
import { useI18n } from "@/i18n/context";
import { Empty } from "@/components/primitives";
import { DirectionValue, MissingValue } from "./DirectionValue";
import {
  decimalSign,
  formatCompactCount,
  formatSignedPct,
  type SectorPerformance,
  type SectorPerformanceItem,
  type SessionCompleteness,
} from "./format";
import { ViewMeta } from "./ViewMeta";

export function SectorPerformanceCard({
  sessionDate,
  completeness,
  sectorPerformance,
}: {
  sessionDate: string | null;
  completeness: SessionCompleteness;
  sectorPerformance: SectorPerformance;
}) {
  const { t, n, money, locale } = useI18n();
  const titleId = useId();
  const sectors = sectorPerformance.sectors ?? [];

  const renderPct = (raw: string) => {
    const dir = decimalSign(raw);
    return (
      <DirectionValue
        direction={dir}
        value={formatSignedPct(raw, dir, n)}
        missingLabel={t("market.missing.unavailable")}
      />
    );
  };

  const renderSectorValue = (item: SectorPerformanceItem) => {
    if (item.total_value === null || item.total_value === undefined) {
      return (
        <MissingValue
          reason={
            item.value_excluded > 0
              ? t("market.missing.withExcluded", { count: item.value_excluded })
              : t("market.missing.value")
          }
        />
      );
    }
    return (
      <div>
        <span className="font-mono tnum text-ink">{money(item.total_value)}</span>
        <div className="text-xs tnum text-faint">
          {t("market.sectors.valueCoverage", {
            covered: item.value_covered,
            excluded: item.value_excluded,
          })}
        </div>
      </div>
    );
  };

  const renderSectorVolume = (item: SectorPerformanceItem) => {
    const formatted = formatCompactCount(item.total_volume, locale, n);
    if (formatted === null) {
      return <MissingValue reason={t("market.missing.volume")} />;
    }
    return (
      <div>
        <span className="font-mono tnum text-ink">{formatted}</span>
        <div className="text-xs tnum text-faint">
          {t("market.sectors.volumeCoverage", { covered: item.volume_covered })}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-labelledby={titleId}
      className="rounded-lg border border-line bg-raised p-4"
    >
      <h2 id={titleId} className="mb-2 text-sm font-medium text-ink">
        {t("market.sectors.title")}
      </h2>
      <ViewMeta
        sessionDate={sessionDate}
        completeness={completeness}
        coverage={sectorPerformance.coverage}
      />

      {sectors.length === 0 ? (
        <Empty message={t("market.sectors.empty")} />
      ) : (
        <>
          <p className="mb-3 text-xs text-faint">{t("market.sectors.sortNote")}</p>

          <ul className="divide-y divide-line md:hidden">
            {sectors.map((item) => (
              <li key={item.sector} className="space-y-2 py-3 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-medium text-ink">{item.sector}</h3>
                  <span className="text-xs tnum text-faint">
                    {t("market.sectors.col.issuers")}: {n(item.issuers_covered, 0)}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {t("market.sectors.breadthSummary", {
                    adv: n(item.advancers, 0),
                    dec: n(item.decliners, 0),
                    unc: n(item.unchanged, 0),
                  })}
                </p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <dt className="text-faint">{t("market.sectors.col.equalWeight")}</dt>
                    <dd className="mt-0.5">{renderPct(item.equal_weight_change_pct)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("market.sectors.col.median")}</dt>
                    <dd className="mt-0.5">{renderPct(item.median_change_pct)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("market.sectors.col.value")}</dt>
                    <dd className="mt-0.5">{renderSectorValue(item)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("market.sectors.col.volume")}</dt>
                    <dd className="mt-0.5">{renderSectorVolume(item)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-faint">
                  <th className="pb-2 pr-4 font-medium">{t("market.sectors.col.sector")}</th>
                  <th className="pb-2 pr-4 text-right font-medium">{t("market.sectors.col.issuers")}</th>
                  <th className="pb-2 pr-4 font-medium">{t("market.sectors.col.breadth")}</th>
                  <th className="pb-2 pr-4 text-right font-medium">{t("market.sectors.col.equalWeight")}</th>
                  <th className="pb-2 pr-4 text-right font-medium">{t("market.sectors.col.median")}</th>
                  <th className="pb-2 pr-4 text-right font-medium">{t("market.sectors.col.value")}</th>
                  <th className="pb-2 text-right font-medium">{t("market.sectors.col.volume")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sectors.map((item) => (
                  <tr key={item.sector}>
                    <td className="py-2.5 pr-4 align-top font-medium text-ink">{item.sector}</td>
                    <td className="py-2.5 pr-4 text-right align-top font-mono tnum text-muted">
                      {n(item.issuers_covered, 0)}
                    </td>
                    <td className="py-2.5 pr-4 align-top text-xs tnum text-muted">
                      {t("market.sectors.breadthSummary", {
                        adv: n(item.advancers, 0),
                        dec: n(item.decliners, 0),
                        unc: n(item.unchanged, 0),
                      })}
                    </td>
                    <td className="py-2.5 pr-4 text-right align-top">
                      {renderPct(item.equal_weight_change_pct)}
                    </td>
                    <td className="py-2.5 pr-4 text-right align-top">
                      {renderPct(item.median_change_pct)}
                    </td>
                    <td className="py-2.5 pr-4 text-right align-top">{renderSectorValue(item)}</td>
                    <td className="py-2.5 text-right align-top">{renderSectorVolume(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
