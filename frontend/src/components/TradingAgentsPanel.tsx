import { Link, useSearchParams } from "react-router-dom";
import { Freshness, type PriceMetadata } from "@/components/Freshness";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Card, Caveat } from "@/components/primitives";

interface DebateTurn {
  round?: number;
  speaker?: string;
  stance?: string;
  thesis?: string;
  key_arguments?: string[];
  counter_points?: string[];
}

interface RiskTurn {
  round?: number;
  speaker?: string;
  risk_posture?: string;
  evaluation?: string;
  risk_arguments?: string[];
  recommended_adjustments?: string[];
}

interface PastLesson {
  scope?: string;
  ticker?: string;
  trade_date?: string;
  final_rating?: string;
  realized_return_pct?: number | null;
  outcome_label?: string | null;
  lesson?: string;
}

interface TradingAgentsTrace {
  decision_log_id?: string | null;
  research_debate?: DebateTurn[];
  research_manager?: {
    consensus_bias?: string;
    investment_plan?: string;
    bull_case_summary?: string;
    bear_case_summary?: string;
    key_catalysts?: string[];
    key_risks?: string[];
  } | null;
  trader_proposal?: {
    proposed_stance?: string;
    horizon?: string;
    thesis?: string;
    position_sizing_note?: string;
    invalidation_conditions?: string[];
  } | null;
  risk_debate?: RiskTurn[];
  portfolio_manager?: {
    final_rating?: string;
    decision_summary?: string;
    risk_adjusted_rationale?: string;
    lessons_applied?: string[];
    key_conditions?: string[];
  } | null;
  past_lessons?: PastLesson[];
}

function hasTraceContent(data: TradingAgentsTrace | null): data is TradingAgentsTrace {
  if (!data || typeof data !== "object") return false;
  return Boolean(
    (data.research_debate && data.research_debate.length > 0) ||
      data.research_manager ||
      data.trader_proposal ||
      (data.risk_debate && data.risk_debate.length > 0) ||
      data.portfolio_manager ||
      (data.past_lessons && data.past_lessons.length > 0),
  );
}

function biasTone(bias: string | undefined): string {
  const normalized = bias?.toLowerCase();
  if (normalized === "bullish") return "border-rise/40 bg-rise/10 text-rise";
  if (normalized === "bearish") return "border-fall/40 bg-fall/10 text-fall";
  return "border-line bg-surface text-muted";
}

function stanceTone(label: string | undefined): string {
  if (label === "strong_buy" || label === "buy") {
    return "border-buy/40 bg-buy/10 text-buy";
  }
  if (label === "watchlist") return "border-watch/40 bg-watch/10 text-watch";
  if (label === "hold") return "border-hold/40 bg-hold/10 text-hold";
  if (label === "reduce" || label === "sell") {
    return "border-sell/40 bg-sell/10 text-sell";
  }
  return "border-line bg-surface text-muted";
}

function groupByRound<T extends { round?: number }>(turns: T[]): Array<[number | null, T[]]> {
  const groups = new Map<number | null, T[]>();
  for (const turn of turns) {
    const key = typeof turn.round === "number" ? turn.round : null;
    const existing = groups.get(key);
    if (existing) existing.push(turn);
    else groups.set(key, [turn]);
  }
  return Array.from(groups.entries());
}

/**
 * Supplemental TradingAgents debate trace ordered so disagreements appear
 * before synthesis and final assessment. Decision-memory history lives in the
 * Decisions tab rather than being duplicated here.
 */
export function TradingAgentsPanel({
  ticker,
  trace,
  provenance,
}: {
  ticker: string;
  trace?: Record<string, unknown> | null;
  provenance?: PriceMetadata;
}) {
  const { t, n, date } = useI18n();
  const [searchParams] = useSearchParams();
  const data = (trace ?? null) as TradingAgentsTrace | null;

  if (!hasTraceContent(data)) {
    return null;
  }

  const decisionsParams = new URLSearchParams(searchParams);
  decisionsParams.set("tab", "decisions");
  const decisionsHref = `/assets/${encodeURIComponent(ticker)}?${decisionsParams.toString()}`;

  const researchTurns = Array.isArray(data.research_debate) ? data.research_debate : [];
  const riskTurns = Array.isArray(data.risk_debate) ? data.risk_debate : [];
  const pastLessons = Array.isArray(data.past_lessons) ? data.past_lessons : [];

  const turnsWithStance = researchTurns.filter(
    (turn) => typeof turn.stance === "string" && turn.stance.trim().length > 0,
  );
  const distinctResearchStances = new Set(
    turnsWithStance.map((turn) => turn.stance!.trim().toLowerCase()),
  );
  const researchDisagreementState: "diverged" | "aligned" | "insufficient" =
    turnsWithStance.length < 2
      ? "insufficient"
      : distinctResearchStances.size > 1
        ? "diverged"
        : "aligned";

  const riskWithPosture = riskTurns.filter(
    (turn) => typeof turn.risk_posture === "string" && turn.risk_posture.trim().length > 0,
  );
  const distinctRiskPostures = new Set(
    riskWithPosture.map((turn) => turn.risk_posture!.trim().toLowerCase()),
  );
  const riskDisagreementState: "diverged" | "aligned" | null =
    riskWithPosture.length < 2
      ? null
      : distinctRiskPostures.size > 1
        ? "diverged"
        : "aligned";

  const biasText = (bias: string | undefined) => {
    if (!bias) return t("asset.missingValue");
    const key = `agents.bias.${bias.toLowerCase()}` as MessageKey;
    const translated = t(key);
    return translated === key ? bias : translated;
  };

  const ratingText = (rating: string | undefined) => {
    if (!rating) return t("asset.missingValue");
    const key = `rec.label.${rating}` as MessageKey;
    const translated = t(key);
    return translated === key ? rating.replace(/_/g, " ") : translated;
  };

  const outcomeText = (label: string | null | undefined) => {
    if (!label) return t("asset.missingValue");
    const key = `decisions.outcome.${label}` as MessageKey;
    const translated = t(key);
    return translated === key ? label : translated;
  };

  const groupedResearch = groupByRound(researchTurns);
  const hasSummaries = Boolean(
    data.research_manager?.bull_case_summary || data.research_manager?.bear_case_summary,
  );

  return (
    <section className="research-report research-trace">
      <div className="research-trace__header flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-raised p-4">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="research-section__title text-sm font-medium text-ink">{t("agents.title")}</h3>
          <p className="research-copy mt-1 text-xs leading-relaxed text-muted">{t("agents.subtitle")}</p>
          <p className="mt-1 text-xs text-faint">{t("agents.decisionsMovedNote")}</p>
          <Freshness data={provenance} label="freshness.priceData" />
        </div>
        <Link
          to={decisionsHref}
          className="inline-flex items-center rounded-md border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-hover max-sm:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
        >
          {t("agents.viewDecisions")}
        </Link>
      </div>

      {/* Stage 1: researcher disagreement before synthesis and final assessment. */}
      <Card
        title={
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-medium text-ink">
              {t("agents.disagreement.title")}
            </h4>
            <span
              className={`rounded border px-2 py-0.5 text-xs font-medium ${
                researchDisagreementState === "diverged"
                  ? "border-watch/40 bg-watch/10 text-watch"
                  : researchDisagreementState === "aligned"
                    ? "border-line bg-surface text-muted"
                    : "border-line bg-surface text-faint"
              }`}
            >
              {t(`agents.disagreement.${researchDisagreementState}` as MessageKey)}
            </span>
          </div>
        }
      >
        <div className="space-y-4">
          {turnsWithStance.length > 0 && (
            <div>
              <p className="mb-2 text-xs text-faint">
                {t("agents.disagreement.speakerStances")}
              </p>
              <ul className="flex flex-wrap gap-2">
                {turnsWithStance.map((turn, idx) => (
                  <li
                    key={`${turn.speaker ?? "speaker"}-${turn.round ?? idx}-${idx}`}
                    className={`rounded border px-2 py-1 text-xs ${biasTone(turn.stance)}`}
                  >
                    <span className="font-medium text-ink">
                      {turn.speaker ?? t("asset.missingValue")}
                    </span>
                    {typeof turn.round === "number" && (
                      <span className="text-muted">
                        {" "}
                        ({t("agents.round", { round: turn.round })})
                      </span>
                    )}
                    <span>: {biasText(turn.stance)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hasSummaries && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="min-w-0 rounded-md border border-line bg-surface p-3">
                <p className="mb-1 text-xs font-medium text-rise">{t("agents.bullSummary")}</p>
                <p className="research-copy text-xs leading-relaxed text-ink/90">
                  {data.research_manager?.bull_case_summary || t("asset.missingValue")}
                </p>
              </div>
              <div className="min-w-0 rounded-md border border-line bg-surface p-3">
                <p className="mb-1 text-xs font-medium text-fall">{t("agents.bearSummary")}</p>
                <p className="research-copy text-xs leading-relaxed text-ink/90">
                  {data.research_manager?.bear_case_summary || t("asset.missingValue")}
                </p>
              </div>
            </div>
          )}

          {groupedResearch.length > 0 ? (
            <div className="space-y-4">
              {groupedResearch.map(([round, turns], groupIdx) => (
                <div key={round ?? `group-${groupIdx}`} className="space-y-2">
                  {round !== null && (
                    <p className="text-xs font-medium text-faint">
                      {t("agents.round", { round })}
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {turns.map((turn, idx) => (
                      <div
                        key={`${turn.speaker ?? "turn"}-${idx}`}
                        className="min-w-0 space-y-2 rounded-md border border-line bg-surface p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-ink">
                            {turn.speaker ?? t("asset.missingValue")}
                          </span>
                          {turn.stance && (
                            <span
                              className={`rounded border px-2 py-0.5 font-medium ${biasTone(turn.stance)}`}
                            >
                              {biasText(turn.stance)}
                            </span>
                          )}
                        </div>
                        {turn.thesis && (
                          <p className="research-copy leading-relaxed text-ink/90">{turn.thesis}</p>
                        )}
                        {turn.key_arguments && turn.key_arguments.length > 0 && (
                          <div>
                            <p className="mb-1 text-faint">{t("agents.keyArguments")}</p>
                            <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                              {turn.key_arguments.map((arg, i) => (
                                <li key={i}>{arg}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {turn.counter_points && turn.counter_points.length > 0 && (
                          <div className="border-t border-line pt-2">
                            <p className="mb-1 font-medium text-watch">
                              {t("agents.counterPoints")}
                            </p>
                            <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                              {turn.counter_points.map((point, i) => (
                                <li key={i}>{point}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">{t("agents.disagreement.empty")}</p>
          )}
        </div>
      </Card>

      {/* Stage 2: Research Manager synthesis. */}
      {data.research_manager && (
        <Card
          title={
            <h4 className="text-sm font-medium text-ink">
              {t("agents.researchManager.title")}
            </h4>
          }
          action={
            data.research_manager.consensus_bias ? (
              <span
                className={`rounded border px-2 py-0.5 text-xs font-medium ${biasTone(
                  data.research_manager.consensus_bias,
                )}`}
              >
                {t("agents.researchManager.consensus")}:{" "}
                {biasText(data.research_manager.consensus_bias)}
              </span>
            ) : undefined
          }
        >
          <div className="space-y-3 text-xs">
            {data.research_manager.investment_plan && (
              <p className="research-copy text-sm leading-relaxed text-ink/90">
                {data.research_manager.investment_plan}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.research_manager.key_catalysts &&
                data.research_manager.key_catalysts.length > 0 && (
                  <div className="min-w-0 rounded-md border border-line bg-surface p-3">
                    <p className="mb-1 font-medium text-rise">
                      {t("agents.researchManager.catalysts")}
                    </p>
                    <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                      {data.research_manager.key_catalysts.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              {data.research_manager.key_risks &&
                data.research_manager.key_risks.length > 0 && (
                  <div className="min-w-0 rounded-md border border-line bg-surface p-3">
                    <p className="mb-1 font-medium text-fall">
                      {t("agents.researchManager.risks")}
                    </p>
                    <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                      {data.research_manager.key_risks.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          </div>
        </Card>
      )}

      {/* Stage 3: Trader proposal and risk committee debate. */}
      {(data.trader_proposal || riskTurns.length > 0) && (
        <div className="space-y-4">
          {data.trader_proposal && (
            <Card
              title={
                <h4 className="text-sm font-medium text-ink">{t("agents.trader.title")}</h4>
              }
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {data.trader_proposal.proposed_stance && (
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-medium ${stanceTone(
                        data.trader_proposal.proposed_stance,
                      )}`}
                    >
                      {ratingText(data.trader_proposal.proposed_stance)}
                    </span>
                  )}
                  {data.trader_proposal.horizon && (
                    <span className="rounded border border-line bg-surface px-2 py-0.5 text-xs text-muted">
                      {data.trader_proposal.horizon}
                    </span>
                  )}
                </div>
              }
            >
              <div className="space-y-3 text-xs">
                {data.trader_proposal.thesis && (
                  <p className="research-copy text-sm leading-relaxed text-ink/90">
                    {data.trader_proposal.thesis}
                  </p>
                )}
                {data.trader_proposal.position_sizing_note && (
                  <div>
                    <p className="mb-0.5 font-medium text-muted">
                      {t("agents.trader.sizing")}
                    </p>
                    <p className="research-copy leading-relaxed text-muted">
                      {data.trader_proposal.position_sizing_note}
                    </p>
                  </div>
                )}
                {data.trader_proposal.invalidation_conditions &&
                  data.trader_proposal.invalidation_conditions.length > 0 && (
                    <div className="rounded-md border border-line bg-surface p-3">
                      <p className="mb-1 font-medium text-watch">
                        {t("agents.trader.invalidation")}
                      </p>
                      <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                        {data.trader_proposal.invalidation_conditions.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            </Card>
          )}

          {riskTurns.length > 0 && (
            <Card
              title={
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium text-ink">
                    {t("agents.risk.title")}
                  </h4>
                  {riskDisagreementState && (
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-medium ${
                        riskDisagreementState === "diverged"
                          ? "border-watch/40 bg-watch/10 text-watch"
                          : "border-line bg-surface text-muted"
                      }`}
                    >
                      {t(`agents.risk.${riskDisagreementState}` as MessageKey)}
                    </span>
                  )}
                </div>
              }
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {riskTurns.map((turn, idx) => (
                  <div
                    key={`${turn.speaker ?? "risk"}-${idx}`}
                    className="min-w-0 space-y-2 rounded-md border border-line bg-surface p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-ink">
                        {turn.speaker ?? t("asset.missingValue")}
                      </span>
                      {typeof turn.round === "number" && (
                        <span className="text-faint">
                          {t("agents.round", { round: turn.round })}
                        </span>
                      )}
                    </div>
                    {turn.risk_posture && (
                      <p className="text-muted">
                        <span className="font-medium text-ink">
                          {t("agents.risk.posture")}:{" "}
                        </span>
                        {turn.risk_posture}
                      </p>
                    )}
                    {turn.evaluation && (
                      <p className="research-copy leading-relaxed text-ink/90">{turn.evaluation}</p>
                    )}
                    {turn.risk_arguments && turn.risk_arguments.length > 0 && (
                      <div>
                        <p className="mb-1 text-faint">{t("agents.risk.arguments")}</p>
                        <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                          {turn.risk_arguments.map((arg, i) => (
                            <li key={i}>{arg}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {turn.recommended_adjustments &&
                      turn.recommended_adjustments.length > 0 && (
                        <div className="border-t border-line pt-2">
                          <p className="mb-1 text-faint">{t("agents.risk.adjustments")}</p>
                          <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                            {turn.recommended_adjustments.map((adj, i) => (
                              <li key={i}>{adj}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Stage 4: Portfolio Manager final assessment, placed after both debates. */}
      {data.portfolio_manager && (
        <Card
          title={
            <h4 className="text-sm font-medium text-ink">{t("agents.final.title")}</h4>
          }
          action={
            data.portfolio_manager.final_rating ? (
              <span
                className={`rounded border px-2 py-0.5 text-xs font-medium ${stanceTone(
                  data.portfolio_manager.final_rating,
                )}`}
              >
                {ratingText(data.portfolio_manager.final_rating)}
              </span>
            ) : undefined
          }
        >
          <div className="space-y-3 text-xs">
            {data.portfolio_manager.decision_summary && (
              <p className="research-copy text-sm leading-relaxed text-ink/90">
                {data.portfolio_manager.decision_summary}
              </p>
            )}
            {data.portfolio_manager.risk_adjusted_rationale && (
              <div>
                <p className="mb-0.5 font-medium text-muted">
                  {t("agents.final.rationale")}
                </p>
                <p className="research-copy leading-relaxed text-muted">
                  {data.portfolio_manager.risk_adjusted_rationale}
                </p>
              </div>
            )}
            {data.portfolio_manager.key_conditions &&
              data.portfolio_manager.key_conditions.length > 0 && (
                <div className="rounded-md border border-line bg-surface p-3">
                  <p className="mb-1 font-medium text-ink">
                    {t("agents.final.keyConditions")}
                  </p>
                  <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                    {data.portfolio_manager.key_conditions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            {data.portfolio_manager.lessons_applied &&
              data.portfolio_manager.lessons_applied.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-ink">
                    {t("agents.final.lessonsApplied")}
                  </p>
                  <ul className="research-copy list-disc space-y-1 pl-4 text-muted">
                    {data.portfolio_manager.lessons_applied.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
          </div>
        </Card>
      )}

      {pastLessons.length > 0 && (
        <details className="rounded-lg border border-line bg-raised px-4 py-3">
          <summary className="flex items-center text-xs font-medium text-muted hover:text-ink max-sm:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise">
            {t("agents.pastLessons.title", { count: pastLessons.length })}
          </summary>
          <div className="mt-3 space-y-3">
            <Caveat>{t("agents.pastLessons.note")}</Caveat>
            <ul className="divide-y divide-line">
              {pastLessons.map((lesson, idx) => {
                const hasReturn =
                  typeof lesson.realized_return_pct === "number" &&
                  Number.isFinite(lesson.realized_return_pct);
                return (
                  <li key={`${lesson.ticker ?? "lesson"}-${idx}`} className="space-y-1 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-ink">
                          {lesson.ticker ?? t("asset.missingValue")}
                        </span>
                        <span className="rounded border border-line bg-surface px-1.5 py-0.5 text-muted">
                          {lesson.scope === "cross_ticker"
                            ? t("agents.pastLessons.scopeCross")
                            : t("agents.pastLessons.scopeSame")}
                        </span>
                        {lesson.final_rating && (
                          <span className="text-muted">{ratingText(lesson.final_rating)}</span>
                        )}
                      </div>
                      <span className="font-mono tnum text-faint">
                        {lesson.trade_date ? date(lesson.trade_date) : t("asset.missingValue")}
                        {" · "}
                        {hasReturn
                          ? `${lesson.realized_return_pct! >= 0 ? "+" : ""}${n(
                              lesson.realized_return_pct,
                              2,
                            )}%`
                          : t("decisions.entryMissing")}
                        {lesson.outcome_label ? ` (${outcomeText(lesson.outcome_label)})` : ""}
                      </span>
                    </div>
                    {lesson.lesson && (
                      <p className="research-copy leading-relaxed text-muted">{lesson.lesson}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      )}
    </section>
  );
}
