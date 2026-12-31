import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n } from "@/i18n/context";
import { Button, Spinner } from "@/components/primitives";
import { useDialogFocus } from "@/components/useDialogFocus";
import { IconButton } from "@/components/workspace/IconButton";

const SEARCH_LIMIT = 15;
const DEBOUNCE_MS = 180;

export type TickerSearchItem = {
  ticker: string;
  name: string | null;
  exchange: string;
  sector: string | null;
  sub_sector: string | null;
  registered: boolean;
};

// Keeps auth headers and 401 expiry handling from api/client without hand-editing schema.d.ts.
type SearchClient = {
  GET(
    path: "/assets/search",
    init: { params: { query: { q: string; limit: number } }; signal?: AbortSignal },
  ): Promise<{ data?: TickerSearchItem[]; error?: unknown }>;
};

const searchClient = api as unknown as SearchClient;

function isDesktopViewport(): boolean {
  if (typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(min-width: 640px)").matches;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function useDebouncedValue(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setDebounced("");
      return;
    }
    const timer = window.setTimeout(() => setDebounced(trimmed), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Global header ticker search opening `/assets/:ticker`.
 *
 * Renders inline from `sm` up and as a 44px trigger opening a top-anchored dialog
 * below `sm`, so the mobile header fits menu, brand mark, bell, locale, and sign-out
 * at 390 px without horizontal overflow or extra sticky chrome height.
 */
export function TickerSearch() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const desktopContainerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const shortcutOrigin = useRef<HTMLElement | null>(null);

  const desktopInputId = useId();
  const desktopListId = useId();
  const mobileInputId = useId();
  const mobileListId = useId();
  const mobileDialogId = useId();

  const trimmed = query.trim();
  const debounced = useDebouncedValue(query, DEBOUNCE_MS);
  const waitingForDebounce = Boolean(trimmed) && debounced !== trimmed;

  const search = useQuery({
    queryKey: ["ticker-search", debounced],
    enabled: Boolean(debounced),
    queryFn: async ({ signal }) => {
      const { data, error } = await searchClient.GET("/assets/search", {
        params: { query: { q: debounced, limit: SEARCH_LIMIT } },
        signal,
      });
      if (error) throw new Error(errorMessage(error, t("search.error")));
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const results = trimmed && !waitingForDebounce ? (search.data ?? []) : [];
  const isLoading = waitingForDebounce || (Boolean(debounced) && search.isFetching);
  const isError = Boolean(trimmed) && !waitingForDebounce && search.isError;
  const isEmpty =
    Boolean(trimmed) &&
    !waitingForDebounce &&
    !search.isFetching &&
    !search.isError &&
    results.length === 0;

  useEffect(() => {
    if (results.length > 0) setActiveIndex(0);
    else setActiveIndex(-1);
  }, [results.length, debounced]);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    (shortcutOrigin.current ?? mobileTriggerRef.current)?.focus();
    shortcutOrigin.current = null;
  }, []);
  const mobilePanel = useDialogFocus(mobileOpen, closeMobile);

  const selectItem = useCallback(
    (item: TickerSearchItem) => {
      navigate(`/assets/${encodeURIComponent(item.ticker)}`);
      setQuery("");
      setActiveIndex(-1);
      setDesktopOpen(false);
      setMobileOpen(false);
      shortcutOrigin.current = null;
      desktopInputRef.current?.blur();
    },
    [navigate],
  );

  // Global `/` and Ctrl/Cmd+K shortcuts route to the inline input on sm+ or the dialog on phones.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isModK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      const isSlash =
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isEditableTarget(event.target);
      if (!isModK && !isSlash) return;
      if (document.querySelector('[aria-modal="true"]')) return;

      event.preventDefault();
      const origin = document.activeElement;
      if (origin instanceof HTMLElement && origin !== document.body && !desktopContainerRef.current?.contains(origin)) {
        shortcutOrigin.current = origin;
      }
      if (isDesktopViewport()) {
        desktopInputRef.current?.focus();
        setDesktopOpen(true);
      } else {
        setMobileOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!desktopOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!desktopContainerRef.current?.contains(event.target as Node)) {
        setDesktopOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [desktopOpen]);

  useEffect(() => {
    if (!mobileOpen || !window.matchMedia) return;
    const desktop = window.matchMedia("(min-width: 640px)");
    desktop.addEventListener("change", closeMobile);
    return () => desktop.removeEventListener("change", closeMobile);
  }, [mobileOpen, closeMobile]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>, isMobile: boolean) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isMobile && !desktopOpen) setDesktopOpen(true);
      if (results.length > 0) {
        setActiveIndex((current) => (current + 1) % results.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isMobile && !desktopOpen) setDesktopOpen(true);
      if (results.length > 0) {
        setActiveIndex((current) => (current <= 0 ? results.length - 1 : current - 1));
      }
      return;
    }

    if (event.key === "Home" && results.length > 0 && (isMobile || desktopOpen)) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === "End" && results.length > 0 && (isMobile || desktopOpen)) {
      event.preventDefault();
      setActiveIndex(results.length - 1);
      return;
    }

    if (event.key === "Enter" && (isMobile || desktopOpen)) {
      if (activeIndex >= 0 && results[activeIndex]) {
        event.preventDefault();
        selectItem(results[activeIndex]);
      }
    }
  };

  const renderPanelContent = (listId: string, mobile: boolean) => {
    const activeId =
      activeIndex >= 0 && results[activeIndex] ? `${listId}-option-${activeIndex}` : undefined;

    return (
      <>
        {!trimmed && (
          <p className="px-3 py-3 text-xs leading-relaxed text-faint">{t("search.idle")}</p>
        )}

        {trimmed && isLoading && (
          <div role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
            <Spinner />
            <span>{t("search.loading")}</span>
          </div>
        )}

        {trimmed && isError && (
          <div role="alert" className="flex flex-col items-start gap-2 px-3 py-3">
            <p className="text-xs font-medium text-fall">{t("search.error")}</p>
            <p className="text-xs text-muted">
              {(search.error as Error | null)?.message ?? t("common.error")}
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                (mobile ? mobileInputRef : desktopInputRef).current?.focus();
                search.refetch();
              }}
            >
              {t("common.retry")}
            </Button>
          </div>
        )}

        {trimmed && isEmpty && (
          <div role="status" className="px-3 py-3">
            <p className="wrap-anywhere text-sm text-muted">{t("search.empty", { query: trimmed })}</p>
            <p className="mt-1 text-xs leading-relaxed text-faint">{t("search.emptyHint")}</p>
          </div>
        )}

        {!isLoading && !isError && results.length > 0 && (
          <div
            id={listId}
            role="listbox"
            aria-label={t("search.resultsLabel")}
            className="divide-y divide-line"
          >
            {results.map((item, index) => {
              const optionId = `${listId}-option-${index}`;
              const selected = index === activeIndex;
              const category = item.sub_sector ?? item.sector;
              return (
                <div
                  key={item.ticker}
                  id={optionId}
                  role="option"
                  aria-selected={selected}
                  data-active={activeId === optionId ? "true" : "false"}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectItem(item)}
                  className={`flex cursor-pointer flex-col gap-0.5 px-3 transition-colors ${
                    mobile ? "min-h-11 justify-center py-2.5" : "py-2"
                  } ${selected ? "bg-hover text-ink" : "text-ink hover:bg-hover/60"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-sm font-semibold text-ink ${selected ? "underline underline-offset-2" : ""}`}>{item.ticker}</span>
                    {!item.registered && (
                      <span className="shrink-0 text-[0.7rem] text-faint">
                        {t("search.unregistered")}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 wrap-anywhere text-xs">
                    <span className="text-muted">
                      {item.name ?? t("search.unnamed")}
                    </span>
                    {category && <span className="text-faint">{category}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  };

  const activeDesktopOptionId =
    desktopOpen && activeIndex >= 0 && results[activeIndex]
      ? `${desktopListId}-option-${activeIndex}`
      : undefined;

  const activeMobileOptionId =
    mobileOpen && activeIndex >= 0 && results[activeIndex]
      ? `${mobileListId}-option-${activeIndex}`
      : undefined;

  useEffect(() => {
    const id = mobileOpen ? activeMobileOptionId : activeDesktopOptionId;
    if (!id) return;
    document.getElementById(id)?.scrollIntoView?.({ block: "nearest" });
  }, [activeDesktopOptionId, activeMobileOptionId, mobileOpen]);

  return (
    <>
      <div
        ref={desktopContainerRef}
        className="ws-ticker-search relative hidden min-w-0 flex-1 max-w-xs sm:block"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            shortcutOrigin.current = null;
            setDesktopOpen(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          (shortcutOrigin.current ?? desktopInputRef.current)?.focus();
          setDesktopOpen(false);
        }}
      >
        <label htmlFor={desktopInputId} className="sr-only">
          {t("search.label")}
        </label>
        <div className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-faint" />
          <input
            ref={desktopInputRef}
            id={desktopInputId}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={t("search.placeholder")}
            aria-autocomplete="list"
            aria-expanded={desktopOpen}
            aria-controls={desktopListId}
            aria-activedescendant={activeDesktopOptionId}
            onFocus={() => setDesktopOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setDesktopOpen(true);
            }}
            onKeyDown={(event) => handleKeyDown(event, false)}
            className="w-full rounded-md border border-line bg-raised py-1.5 pl-8 pr-14 text-xs text-ink placeholder:text-faint transition-colors hover:border-muted/50 focus-visible:border-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
          />
          {query ? (
            <button
              type="button"
              aria-label={t("search.clear")}
              onClick={() => {
                setQuery("");
                setActiveIndex(-1);
                setDesktopOpen(true);
                desktopInputRef.current?.focus();
              }}
              className="absolute right-1.5 rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rise"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2 hidden rounded border border-line bg-surface px-1 py-0.5 font-mono text-[0.65rem] text-faint lg:inline"
            >
              {t("search.shortcut")}
            </kbd>
          )}
        </div>

        {desktopOpen && (
          <div className="ws-search-results absolute left-0 right-0 top-full z-30 mt-2 max-h-96 overflow-y-auto rounded-lg border border-line bg-surface shadow-lg">
            {renderPanelContent(desktopListId, false)}
          </div>
        )}
      </div>

      <IconButton
        ref={mobileTriggerRef}
        type="button"
        label={t("search.open")}
        aria-expanded={mobileOpen}
        aria-controls={mobileDialogId}
        onClick={() => setMobileOpen(true)}
        className="ws-header-icon inline-flex shrink-0 items-center justify-center text-muted sm:hidden max-sm:size-11 max-sm:shrink-0"
      >
        <SearchIcon className="h-4 w-4" />
      </IconButton>

      {mobileOpen &&
        createPortal(
          <div className="workspace-overlay ws-search-overlay fixed inset-0 z-50 sm:hidden">
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              onClick={closeMobile}
              className="absolute inset-0 bg-black/60"
            />
            <div
              ref={mobilePanel}
              id={mobileDialogId}
              role="dialog"
              aria-modal="true"
              aria-label={t("search.label")}
              className="relative z-10 border-b border-line bg-surface shadow-xl"
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <label htmlFor={mobileInputId} className="sr-only">
                  {t("search.label")}
                </label>
                <div className="relative flex min-w-0 flex-1 items-center">
                  <SearchIcon className="pointer-events-none absolute left-3 h-4 w-4 text-faint" />
                  <input
                    ref={mobileInputRef}
                    id={mobileInputId}
                    type="text"
                    role="combobox"
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    placeholder={t("search.label")}
                    aria-autocomplete="list"
                    aria-expanded="true"
                    aria-controls={mobileListId}
                    aria-activedescendant={activeMobileOptionId}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => handleKeyDown(event, true)}
                    className="min-h-11 w-full rounded-md border border-line bg-raised py-2 pl-9 pr-11 text-base text-ink placeholder:text-faint focus-visible:border-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label={t("search.clear")}
                      onClick={() => {
                        setQuery("");
                        setActiveIndex(-1);
                        mobileInputRef.current?.focus();
                      }}
                      className="absolute right-0 inline-flex size-11 items-center justify-center rounded-md text-faint transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rise"
                    >
                      <CloseIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeMobile}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-md px-3 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
                >
                  {t("search.close")}
                </button>
              </div>
              <div className="max-h-[min(60dvh,24rem)] overflow-y-auto border-t border-line bg-surface">
                {renderPanelContent(mobileListId, true)}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function SearchIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.5 13.5 3.5 3.5" />
    </svg>
  );
}

function CloseIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 5 15 15M15 5 5 15" />
    </svg>
  );
}
