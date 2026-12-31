import { useEffect, useRef } from "react";
import { Button, ErrorNote } from "@/components/primitives";
import { useI18n } from "@/i18n/context";
import { WIDGET_META, type DashboardWidgetId } from "./types";

interface LayoutEditorProps {
  id: string;
  draft: DashboardWidgetId[];
  available: DashboardWidgetId[];
  saving: boolean;
  error: string | null;
  onChange: (next: DashboardWidgetId[]) => void;
  onSave: React.MouseEventHandler<HTMLButtonElement>;
  onCancel: () => void;
  onReset: () => void;
}

export function LayoutEditor({
  id,
  draft,
  available,
  saving,
  error,
  onChange,
  onSave,
  onCancel,
  onReset,
}: LayoutEditorProps) {
  const { t } = useI18n();
  const pendingFocus = useRef<{ widget: DashboardWidgetId; dir: "up" | "down" | "toggle" } | null>(null);
  const buttonRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({});

  const hidden = available.filter((widget) => !draft.includes(widget));

  // Keep keyboard focus on the moved widget's button so repeated reorders work without tabbing.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const primary = buttonRefs.current[`${target.widget}:${target.dir}`];
    const fallback = buttonRefs.current[`${target.widget}:${target.dir === "up" ? "down" : "up"}`];
    const nextFocus = primary && !primary.disabled ? primary : fallback;
    nextFocus?.focus();
  }, [draft]);

  const move = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= draft.length) return;
    const next = [...draft];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    pendingFocus.current = { widget: moved, dir: delta === -1 ? "up" : "down" };
    onChange(next);
  };

  const hide = (widget: DashboardWidgetId) => {
    pendingFocus.current = { widget, dir: "toggle" };
    onChange(draft.filter((item) => item !== widget));
  };

  const show = (widget: DashboardWidgetId) => {
    if (draft.includes(widget)) return;
    pendingFocus.current = { widget, dir: "toggle" };
    onChange([...draft, widget]);
  };

  return (
    <section
      id={id}
      aria-label={t("dashboard.editor.label")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) onCancel();
      }}
      className="space-y-4 rounded-lg border border-line bg-raised p-4"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-medium text-ink">{t("dashboard.editor.label")}</h2>
        <p className="text-xs leading-relaxed text-muted">{t("dashboard.editor.hint")}</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-medium text-muted">{t("dashboard.editor.visible")}</h3>
        {draft.length === 0 ? (
          <p className="rounded-md border border-line bg-surface px-3 py-2.5 text-xs text-muted">
            {t("dashboard.editor.noVisible")}
          </p>
        ) : (
          <ol className="divide-y divide-line rounded-md border border-line bg-surface">
            {draft.map((widget, index) => {
              const meta = WIDGET_META[widget];
              const name = t(meta.title);
              return (
                <li
                  key={widget}
                  className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 w-5 shrink-0 font-mono text-xs tnum text-faint">
                      {index + 1}.
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{name}</p>
                      <p className="text-xs text-faint">{t(meta.description)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <button
                      ref={(node) => {
                        buttonRefs.current[`${widget}:up`] = node;
                      }}
                      type="button"
                      disabled={saving || index === 0}
                      aria-label={t("dashboard.editor.moveUpAria", { name })}
                      onClick={() => move(index, -1)}
                      className="inline-flex items-center justify-center rounded-md border border-line bg-transparent px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11 max-sm:min-w-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
                    >
                      {t("dashboard.editor.moveUp")}
                    </button>
                    <button
                      ref={(node) => {
                        buttonRefs.current[`${widget}:down`] = node;
                      }}
                      type="button"
                      disabled={saving || index === draft.length - 1}
                      aria-label={t("dashboard.editor.moveDownAria", { name })}
                      onClick={() => move(index, 1)}
                      className="inline-flex items-center justify-center rounded-md border border-line bg-transparent px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11 max-sm:min-w-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
                    >
                      {t("dashboard.editor.moveDown")}
                    </button>
                    <Button
                      ref={(node) => {
                        buttonRefs.current[`${widget}:toggle`] = node;
                      }}
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      aria-label={t("dashboard.editor.hideAria", { name })}
                      onClick={() => hide(widget)}
                    >
                      {t("dashboard.editor.hide")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {hidden.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-muted">{t("dashboard.editor.hidden")}</h3>
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {hidden.map((widget) => {
              const meta = WIDGET_META[widget];
              const name = t(meta.title);
              return (
                <li
                  key={widget}
                  className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-muted">{name}</p>
                    <p className="text-xs text-faint">{t(meta.description)}</p>
                  </div>
                  <Button
                    ref={(node) => {
                      buttonRefs.current[`${widget}:toggle`] = node;
                    }}
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    aria-label={t("dashboard.editor.showAria", { name })}
                    onClick={() => show(widget)}
                  >
                    {t("dashboard.editor.show")}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {error && (
        <div role="alert">
          <ErrorNote message={error} />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onReset}>
          {t("dashboard.editor.reset")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="button" variant="primary" size="sm" busy={saving} onClick={onSave}>
            {saving ? t("dashboard.editor.saving") : t("dashboard.editor.save")}
          </Button>
        </div>
      </div>
    </section>
  );
}
