import { useState } from "react";
import { useI18n } from "@/i18n/context";
import { Button, Card, Field, inputClass } from "@/components/primitives";
import { PanelBody } from "@/trader/components";
import {
  holdoutBody,
  holdoutLoosens,
  holdoutProblem,
  holdoutText,
  useHoldout,
  type BacktestWindow,
  type HoldoutInfo,
} from "@/trader/holdout";
import { useSaveHoldout } from "@/trader/mutations";
import { StepUpDialog } from "@/trader/StepUpDialog";
import { OriginBadge } from "@/trader/components";
import type { StrategyBacktests } from "@/trader/types";

/**
 * Where the owner decides which data is set aside for testing, and sees how much of it has been
 * spent. Everything here is a backtest; nothing on this card can place an order.
 */
export function HoldoutCard() {
  const { t } = useI18n();
  const query = useHoldout();
  return (
    <Card
      title={
        <h2 className="flex items-center gap-2 text-sm font-medium text-ink">
          {t("trader.holdout.title")}
          <OriginBadge origin="BACKTEST" />
        </h2>
      }
    >
      <p className="mb-4 max-w-prose text-sm text-muted">{t("trader.holdout.intro")}</p>
      <PanelBody query={query}>
        {(info) => <HoldoutForm key={info?.holdout_start ?? "none"} info={normalise(info)} />}
      </PanelBody>
    </Card>
  );
}

/** An answer of the wrong shape is shown as "no holdout", never allowed to take the page down. */
function normalise(raw: Partial<HoldoutInfo> | null | undefined): HoldoutInfo {
  return {
    holdout_start: typeof raw?.holdout_start === "string" ? raw.holdout_start : null,
    history_start: typeof raw?.history_start === "string" ? raw.history_start : null,
    history_end: typeof raw?.history_end === "string" ? raw.history_end : null,
    suggested_start: typeof raw?.suggested_start === "string" ? raw.suggested_start : null,
    strategies_tested: typeof raw?.strategies_tested === "number" ? raw.strategies_tested : 0,
    runs: typeof raw?.runs === "number" ? raw.runs : 0,
  };
}

function HoldoutForm({ info }: { info: HoldoutInfo }) {
  const { t, dateTime } = useI18n();
  const save = useSaveHoldout();
  const stored = holdoutText(info.holdout_start);
  const [text, setText] = useState(stored);
  const [stepUp, setStepUp] = useState(false);
  const [saved, setSaved] = useState(false);

  const problem = holdoutProblem(text);
  const changed = text.trim() !== stored;
  const needsPassword = changed && problem === null && holdoutLoosens(info.holdout_start, text);

  const send = (grant?: string) =>
    save.mutate(
      { holdoutStart: text.trim() === "" ? null : holdoutBody(text), stepUp: grant },
      {
        onSuccess: () => {
          setSaved(true);
          setStepUp(false);
        },
        onError: (e) => {
          // The server decides: if it wants a password the screen did not predict, ask now.
          if (e.code === "step_up_required" && !grant) setStepUp(true);
          else setStepUp(false);
        },
      },
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed || problem !== null) return;
        if (needsPassword) setStepUp(true);
        else send();
      }}
    >
      <p className="text-sm text-ink">
        {info.holdout_start
          ? t("trader.holdout.current", { date: dateTime(info.holdout_start) })
          : t("trader.holdout.notSet")}
      </p>
      {info.history_start && info.history_end && (
        <p className="text-xs text-muted">
          {t("trader.holdout.history", { from: dateTime(info.history_start), to: dateTime(info.history_end) })}
        </p>
      )}
      <p className="text-xs text-muted">
        {info.suggested_start
          ? t("trader.holdout.suggested", { date: dateTime(info.suggested_start) })
          : t("trader.holdout.noSuggestion")}
      </p>
      {info.holdout_start && (
        <p className="text-sm text-watch">
          {t("trader.holdout.counter", { strategies: info.strategies_tested, runs: info.runs })}
        </p>
      )}
      <p className="max-w-prose text-xs text-muted">{t("trader.holdout.spend")}</p>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-end">
        <Field label={t("trader.holdout.field")}>
          <input
            className={`${inputClass} font-mono tnum ${problem ? "border-fall/60" : ""}`}
            value={text}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={problem !== null}
            onChange={(e) => {
              setSaved(false);
              setText(e.target.value);
            }}
          />
        </Field>
        {info.suggested_start && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSaved(false);
              setText(holdoutText(info.suggested_start));
            }}
          >
            {t("trader.holdout.useSuggested")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">{t("trader.holdout.fieldHint")}</p>
      {problem && (
        <p role="alert" className="text-xs text-fall">
          {t(problem)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button type="submit" busy={save.isPending} disabled={!changed || problem !== null}>
          {t("trader.holdout.save")}
        </Button>
        <p className="text-sm text-muted" role="status" aria-live="polite">
          {saved
            ? t("trader.holdout.saved")
            : needsPassword
              ? t("trader.holdout.stepUpNote")
              : !changed
                ? t("trader.holdout.noChange")
                : ""}
        </p>
      </div>
      {save.error && !stepUp && (
        <p role="alert" className="text-sm text-fall">
          {save.error.message}
        </p>
      )}
      {stepUp && (
        <StepUpDialog scope="RAISE_LIMIT" onCancel={() => setStepUp(false)} onGranted={(grant) => send(grant)} />
      )}
    </form>
  );
}

/** Which slice of the stored candles the next backtest run trades. */
export function WindowSelect({
  value,
  onChange,
  holdoutSet,
}: {
  value: BacktestWindow;
  onChange: (next: BacktestWindow) => void;
  holdoutSet: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label={t("trader.window.label")}>
        <select
          className={inputClass}
          value={holdoutSet ? value : "all"}
          disabled={!holdoutSet}
          onChange={(e) => onChange(e.target.value as BacktestWindow)}
        >
          <option value="all">{t("trader.window.all")}</option>
          <option value="development">{t("trader.window.development")}</option>
          <option value="holdout">{t("trader.window.holdout")}</option>
        </select>
      </Field>
      {!holdoutSet && <p className="pb-2 text-xs text-muted">{t("trader.window.needHoldout")}</p>}
    </div>
  );
}

type ByWindow = NonNullable<StrategyBacktests["by_window"]>;

const pct = (v: string | null | undefined) => (v === null || v === undefined ? "-" : `${v}%`);

/** Development and holdout results of one strategy next to each other, always labelled backtest. */
export function WindowCompare({ byWindow }: { byWindow: ByWindow | null | undefined }) {
  const { t } = useI18n();
  const rows = (["development", "holdout"] as const).map((w) => ({ w, s: byWindow?.[w] ?? null }));
  if (rows.every((r) => r.s === null)) return null;
  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
        {t("trader.window.compare.title")}
        <OriginBadge origin="BACKTEST" />
      </h3>
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-[28rem] text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="pb-2 pr-3 font-medium" />
              <th className="pb-2 pr-3 text-right font-medium">{t("trader.backtests.col.trades")}</th>
              <th className="pb-2 pr-3 text-right font-medium">{t("trader.backtests.col.winRate")}</th>
              <th className="pb-2 pr-3 text-right font-medium">{t("trader.strat.col.expectancy")}</th>
              <th className="pb-2 text-right font-medium">{t("trader.strat.sum.profitFactor")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ w, s }) => (
              <tr key={w}>
                <td className="py-2 pr-3 text-xs">{t(`trader.window.${w}` as const)}</td>
                {s === null ? (
                  <td colSpan={4} className="py-2 text-xs text-muted">
                    {t("trader.window.compare.none")}
                  </td>
                ) : (
                  <>
                    <td className="py-2 pr-3 text-right font-mono tnum">{s.trades}</td>
                    <td className="py-2 pr-3 text-right font-mono tnum">{pct(s.win_rate_pct)}</td>
                    <td className="py-2 pr-3 text-right font-mono tnum">{s.expectancy_idr ?? "-"}</td>
                    <td className="py-2 text-right font-mono tnum">{s.profit_factor ?? "-"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">{t("trader.window.compare.note")}</p>
    </div>
  );
}
