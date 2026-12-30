import { useI18n } from "@/i18n/context";
import { fields, observations, text, type Fields } from "./figures";

export function CorrelationMatrix({ data, title }: { data: Fields; title: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const matrix = fields(data.matrix);
  const tickers = Object.keys(matrix);
  if (data.available !== true || !tickers.length) {
    return <p className="text-sm text-muted">{text(data.reason) ?? t("portfolio.noCorrelation")}</p>;
  }
  const coefficients = new Intl.NumberFormat(i18n.locale, {
    minimumFractionDigits: 3, maximumFractionDigits: 6,
  });

  return (
    <>
      <p className="mb-3 text-xs text-muted">{observations(i18n, data)}</p>
      <div
        role="region"
        aria-label={title}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
      >
        <table aria-label={title} className="w-full text-right font-mono text-sm whitespace-nowrap tnum">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="sticky left-0 bg-raised py-2 pr-3 text-left font-sans font-medium">
                {t("portfolio.ticker")}
              </th>
              {tickers.map((ticker) => (
                <th key={ticker} scope="col" className="px-3 py-2 font-medium">{ticker}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {tickers.map((ticker) => {
              const row = fields(matrix[ticker]);
              return (
                <tr key={ticker}>
                  <th scope="row" className="sticky left-0 bg-raised py-2 pr-3 text-left font-medium">{ticker}</th>
                  {tickers.map((other) => {
                    const value = row[other];
                    return (
                      <td key={other} className="px-3 py-2">
                        {typeof value === "number" && Number.isFinite(value) ? coefficients.format(value) : (
                          <span className="block w-32 font-sans text-xs whitespace-normal text-muted">
                            {text(data.reason) ?? t("portfolio.noCoefficient")}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
