import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { AlertsWidget } from "@/components/dashboard/AlertsWidget";
import { LayoutEditor } from "@/components/dashboard/LayoutEditor";
import { MarketOverviewWidget } from "@/components/dashboard/MarketOverviewWidget";
import { PortfolioWidget } from "@/components/dashboard/PortfolioWidget";
import { StockPicksWidget } from "@/components/dashboard/StockPicksWidget";
import { WatchlistWidget } from "@/components/dashboard/WatchlistWidget";
import type { DashboardLayoutData, DashboardWidgetId } from "@/components/dashboard/types";
import { Button, Card, Empty, ErrorNote, Loading } from "@/components/primitives";
import { useI18n } from "@/i18n/context";

function renderWidget(widget: DashboardWidgetId) {
  switch (widget) {
    case "watchlist":
      return <WatchlistWidget key={widget} />;
    case "portfolio":
      return <PortfolioWidget key={widget} />;
    case "market_overview":
      return <MarketOverviewWidget key={widget} />;
    case "alerts":
      return <AlertsWidget key={widget} />;
    case "stock_picks":
      return <StockPicksWidget key={widget} />;
  }
}

export function Dashboard() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const editorId = useId();
  const customizeButtonRef = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const submitter = useRef<HTMLButtonElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardWidgetId[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const layout = useQuery({
    queryKey: ["dashboard-layout"],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/me/dashboard", { signal });
      if (error || !data) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
  });

  const saveLayout = useMutation({
    mutationFn: async (widgets: DashboardWidgetId[]) => {
      const { data, error } = await api.PUT("/me/dashboard", {
        body: { widgets },
      });
      if (error || !data) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: (data: DashboardLayoutData) => {
      queryClient.setQueryData(["dashboard-layout"], data);
      setSaveError(null);
      setEditing(false);
      setSavedNotice(true);
      customizeButtonRef.current?.focus();
    },
    onError: (caught: Error) => {
      setSavedNotice(false);
      setSaveError(caught.message);
    },
  });

  useEffect(() => {
    // A pending save disables its button. Restore lost focus only if the user hasn't moved on.
    if (saveLayout.error && document.activeElement === document.body) submitter.current?.focus();
  }, [saveLayout.error]);

  const save = (button: HTMLButtonElement, widgets: DashboardWidgetId[]) => {
    submitter.current = button;
    setSaveError(null);
    saveLayout.mutate(widgets);
  };

  const openEditor = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!layout.data) return;
    opener.current = event.currentTarget;
    customizeButtonRef.current?.focus();
    setDraft(layout.data.widgets);
    setSaveError(null);
    setSavedNotice(false);
    setEditing(true);
  };

  const closeEditor = () => {
    setEditing(false);
    setSaveError(null);
    opener.current?.focus();
  };

  const data = layout.data;

  return (
    <div className="space-y-6 wrap-anywhere">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-ink">{t("dashboard.title")}</h1>
          <p className="mt-1 text-xs text-muted">{t("dashboard.subtitle")}</p>
        </div>

        {data && (
          <button
            ref={customizeButtonRef}
            type="button"
            aria-expanded={editing}
            aria-controls={editing ? editorId : undefined}
            aria-disabled={saveLayout.isPending}
            onKeyDown={(event) => {
              if (editing && !saveLayout.isPending && event.key === "Escape") closeEditor();
            }}
            onClick={saveLayout.isPending ? undefined : editing ? closeEditor : openEditor}
            className="inline-flex items-center justify-center rounded-md border border-line bg-transparent px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-ink max-sm:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
          >
            {editing ? t("dashboard.closeCustomize") : t("dashboard.customize")}
          </button>
        )}
      </div>

      {savedNotice && (
        <p role="status" className="text-xs font-medium text-rise">
          {t("dashboard.saved")}
        </p>
      )}

      {layout.isLoading ? (
        <Loading label={t("dashboard.loading")} />
      ) : layout.isError || !data ? (
        <div role="alert">
          <ErrorNote
            message={layout.error?.message ?? t("common.error")}
            onRetry={() => layout.refetch()}
          />
        </div>
      ) : (
        <>
          {editing && (
            <LayoutEditor
              id={editorId}
              draft={draft}
              available={data.available_widgets}
              saving={saveLayout.isPending}
              error={saveError}
              onChange={(next) => {
                setSaveError(null);
                setDraft(next);
              }}
              onSave={(event) => save(event.currentTarget, draft)}
              onCancel={closeEditor}
              onReset={() => {
                setSaveError(null);
                setDraft([...data.available_widgets]);
              }}
            />
          )}

          {data.is_default && !editing && (
            <p className="text-xs text-faint">{t("dashboard.defaultNote")}</p>
          )}

          {data.widgets.length === 0 ? (
            <Card>
              {!editing && saveError && (
                <div role="alert">
                  <ErrorNote message={saveError} />
                </div>
              )}
              <Empty
                message={t("dashboard.emptyTitle")}
                hint={t("dashboard.emptyHint")}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saveLayout.isPending}
                      onClick={editing ? closeEditor : openEditor}
                    >
                      {editing ? t("dashboard.closeCustomize") : t("dashboard.customize")}
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={editing}
                      busy={saveLayout.isPending}
                      onClick={(event) => save(event.currentTarget, [...data.available_widgets])}
                    >
                      {t("dashboard.restoreDefault")}
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : (
            // One ordered vertical stack keeps DOM order, Tab order, and up/down order identical.
            <div className="space-y-4">
              {data.widgets.map((widget) => renderWidget(widget))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
