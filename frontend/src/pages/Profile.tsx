import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { useToast } from "@/components/toastContext";
import { Button, Card, Caveat, ErrorNote, Loading } from "@/components/primitives";
import { PageHeader, PageLayout } from "@/components/workspace/Page";
import { RiskScreening } from "@/components/RiskScreening";
import type { components } from "@/api/schema";
import "./pilot.css";

const FIELDS = [
  { key: "investment_horizon", options: ["short", "medium", "long"] },
  { key: "risk_appetite", options: ["conservative", "moderate", "aggressive"] },
  { key: "experience_level", options: ["beginner", "intermediate", "advanced"] },
  { key: "explanation_depth", options: ["brief", "standard", "detailed"] },
  { key: "privacy_mode", options: ["standard", "high"] },
] as const;

type Update = NonNullable<
  components["schemas"]["PreferencesUpdate"]
>;
type FieldKey = (typeof FIELDS)[number]["key"];
type Draft = { [K in FieldKey]: NonNullable<Update[K]> };

/**
 * How this investor invests, and what the analysis should do with that.
 *
 * The Memory Manager has stored these since the AI layer landed, and the
 * prompt context has carried them - but nothing ever set them, so every
 * analysis was written for the defaults. This is the screen that makes the
 * preference real.
 */
export function Profile() {
  const { t } = useI18n();
  const groupId = useId();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const preferences = useQuery({
    queryKey: ["preferences"],
    queryFn: async () => {
      const { data, error: failed } = await api.GET("/me/preferences");
      if (failed) throw new Error(errorMessage(failed, t("common.error")));
      return data;
    },
  });

  useEffect(() => {
    if (!preferences.data) return;
    setDraft({
      investment_horizon: preferences.data.investment_horizon,
      risk_appetite: preferences.data.risk_appetite,
      experience_level: preferences.data.experience_level,
      explanation_depth: preferences.data.explanation_depth,
      privacy_mode: preferences.data.privacy_mode,
    });
  }, [preferences.data]);

  const save = useMutation({
    mutationFn: async (patch: Update) => {
      const { data, error: failed } = await api.PATCH("/me/preferences", { body: patch });
      if (failed) throw new Error(errorMessage(failed, t("common.error")));
      return data;
    },
    onSuccess: () => {
      setError(null);
      toast.show({ title: t("profile.saved"), tone: "success" });
      queryClient.invalidateQueries({ queryKey: ["preferences"] });
    },
    onError: (caught: Error) => setError(caught.message),
  });

  const stated = new Set(preferences.data?.stated ?? []);

  return (
    <PageLayout width="reading">
    <div className="workspace-pilot space-y-6">
      <PageHeader title={t("profile.title")} description={t("profile.intro")} />

      {error && <ErrorNote message={error} onRetry={() => setError(null)} />}

      <RiskScreening />

      {preferences.isError ? (
        <ErrorNote
          message={(preferences.error as Error).message}
          onRetry={() => preferences.refetch()}
        />
      ) : preferences.isLoading || !draft ? (
        <Loading />
      ) : (
        <Card title={t("profile.howYouInvest")}>
            <div className="workspace-profile-groups">
            {FIELDS.map(({ key, options }) => (
              // A fieldset, not a label: a label hands a click on its text to the first button, which saves.
              // Buttons rather than a select, so all three options are in view.
                <fieldset key={key} className="workspace-profile-group min-w-0" aria-describedby={`${groupId}-${key}-hint`}>
                  <legend className="mb-3 text-sm font-medium text-ink">
                  {t(`profile.${key}` as MessageKey)}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {options.map((option) => {
                    const active = draft[key] === option;
                    return (
                        <Button
                        key={option}
                        type="button"
                          variant={active ? "primary" : "ghost"}
                        aria-pressed={active}
                        onClick={() => {
                          setDraft({ ...draft, [key]: option } as Draft);
                          save.mutate({ [key]: option } as Update);
                        }}
                          className="workspace-profile-choice aria-pressed:underline"
                      >
                        {t(`profile.${key}.${option}` as MessageKey)}
                        </Button>
                    );
                  })}
                  {/* Says plainly whether this is an answer or a stand-in. An
                      inferred or defaulted preference reflected back as though
                      the reader chose it is how a product starts being confidently
                      wrong about people. */}
                  {!stated.has(key) && (
                    <span className="self-center text-xs text-faint">
                      {t("profile.notStated")}
                    </span>
                  )}
                </div>
                  <p id={`${groupId}-${key}-hint`} className="mt-3 text-xs text-muted">{t(`profile.${key}.hint` as MessageKey)}</p>
              </fieldset>
            ))}
          </div>

          <Caveat>{t("profile.framingCaveat")}</Caveat>
        </Card>
      )}
    </div>
    </PageLayout>
  );
}
