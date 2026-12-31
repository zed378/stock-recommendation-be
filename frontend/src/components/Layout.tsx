import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "@/auth/context";
import { useI18n } from "@/i18n/context";
import type { Locale } from "@/i18n/context";
import { NotificationBell } from "@/components/Notifications";
import { SidebarDrawer, SidebarNav } from "@/components/Sidebar";
import { TickerSearch } from "@/components/TickerSearch";
import { useSidebarVisible } from "@/components/useSidebarVisible";
import { useEvents } from "@/realtime/useEvents";
import { StateBar } from "@/trader/StateBar";
import { BrandMark, BrandWordmark } from "@/components/Brand";
import { IconButton } from "@/components/workspace/IconButton";
import "@/components/workspace/shell.css";

/**
 * The application shell.
 *
 * The disclaimer sits in the footer of every page rather than behind a dialog
 * that gets dismissed once and never seen again. Section 26 requires it to be
 * present on output, and a modal accepted six months ago is not present.
 */
export function Layout() {
  const { t, locale, setLocale } = useI18n();
  const { user, signOut } = useAuth();

  // One socket for the session, opened here because this shell wraps every
  // authenticated screen and unmounts on sign-out. Events invalidate the
  // cached queries they concern; the slower polls elsewhere stay as the floor
  // under it, for the case where a proxy refuses the upgrade.
  useEvents(Boolean(user));

  const [drawerOpen, setDrawerOpen] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const stickyHeader = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = stickyHeader.current;
    if (!header) return;
    // Locale and a wrapped Trader reason can both change the sticky obstruction.
    const measure = () => {
      const height = header.getBoundingClientRect().height;
      if (height > 0) shell.current?.style.setProperty("--ws-sticky-header-height", `${height}px`);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  // The desktop column can be put away to give the page the whole width. The drawer on a narrow
  // screen is a separate thing and is unaffected.
  const sidebar = useSidebarVisible();
  const desktopToggle = useRef<HTMLButtonElement>(null);
  const wasVisible = useRef(sidebar.visible);
  useEffect(() => {
    if (wasVisible.current !== sidebar.visible) desktopToggle.current?.focus();
    wasVisible.current = sidebar.visible;
  }, [sidebar.visible]);
  // Stable identity. Not what fixed the drawer - it compares the path itself
  // now - but an inline arrow here was what made an effect depending on it run
  // on every render, and leaving that trap set for the next caller is worse
  // than the one line it costs to remove.
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  return (
    <div ref={shell} className="workspace-shell min-h-full lg:flex">
      {/* A column on wide screens, a drawer below. Fixed rather than scrolling
          with the page: navigation that scrolls away is navigation you have to
          scroll back for. */}
      {sidebar.visible && (
        <aside
          id="app-sidebar"
          className="ws-sidebar hidden shrink-0 border-r border-line lg:block"
        >
          <div className="ws-sidebar-scroll sticky top-0 flex h-screen flex-col overflow-y-auto px-2">
            <div className="ws-sidebar-brand flex items-center justify-between pr-1">
              <NavLink
                to="/"
                aria-label={t("app.shortName")}
                className="flex items-center gap-2 px-3 pb-1 pt-4 text-sm font-semibold tracking-tight text-ink"
              >
                <BrandWordmark className="h-8 w-28" />
              </NavLink>
              <IconButton
                ref={desktopToggle}
                type="button"
                onClick={sidebar.hide}
                label={t("nav.hideMenu")}
                aria-expanded
                aria-controls="app-sidebar"
                className="ws-header-icon text-muted"
              >
                {/* Two chevrons pointing at the edge it folds into. */}
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                  <path
                    d="M8.5 3.5 4 8l4.5 4.5M13 3.5 8.5 8l4.5 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </IconButton>
            </div>
            <SidebarNav />
          </div>
        </aside>
      )}

      <SidebarDrawer open={drawerOpen} onClose={closeDrawer} />

      <div className="ws-shell-body flex min-h-screen w-full min-w-0 flex-col">
        <header ref={stickyHeader} className="ws-shell-header sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
          <div className="ws-header-controls relative flex items-center gap-3 px-4 py-3 max-sm:gap-1 max-sm:px-2 max-sm:py-1.5">
            <IconButton
              onClick={() => setDrawerOpen(true)}
              label={t("nav.openMenu")}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              className="ws-header-icon text-muted max-sm:inline-flex max-sm:size-11 max-sm:shrink-0 max-sm:items-center max-sm:justify-center lg:hidden"
            >
              {/* Drawn rather than imported: one glyph is not worth an icon
                  dependency, and an emoji would inherit the platform's idea of
                  what a menu looks like. */}
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path
                  d="M2 4.5h14M2 9h14M2 13.5h14"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </IconButton>

            {/* Brings the desktop column back. Only present while it is put away. */}
            {!sidebar.visible && (
              <IconButton
                ref={desktopToggle}
                type="button"
                onClick={sidebar.show}
                label={t("nav.openMenu")}
                aria-expanded={false}
                aria-controls="app-sidebar"
                className="ws-header-icon hidden text-muted lg:inline-flex"
              >
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path
                    d="M2 4.5h14M2 9h14M2 13.5h14"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </IconButton>
            )}

            <NavLink
              to="/"
              aria-label={t("app.shortName")}
              className={`flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-ink max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-center max-[23rem]:hidden ${
                sidebar.visible ? "lg:hidden" : ""
              }`}
            >
              <BrandMark className="h-5 w-5" />
              <span className="max-sm:hidden">{t("app.shortName")}</span>
            </NavLink>

            <div className="ws-header-actions ml-auto flex min-w-0 flex-1 items-center justify-end gap-3 max-sm:gap-1">
              {user && <TickerSearch />}
              {user && <NotificationBell />}
              <LocaleSwitch
                locale={locale}
                onChange={setLocale}
                label={t("nav.language")}
              />
              {user && (
                <>
                  <span className="ws-header-email hidden max-w-40 truncate text-xs text-faint md:inline">
                    {user.email}
                  </span>
                  <button
                    onClick={signOut}
                    className="ws-sign-out shrink-0 rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-ink max-sm:min-h-11 max-sm:px-2 max-sm:whitespace-nowrap"
                  >
                    {t("nav.signOut")}
                  </button>
                </>
              )}
            </div>
          </div>
          {/* Inside the sticky header, so the Trader's state and the HALT control
              stay on screen on every page and while scrolling. */}
          <StateBar />
        </header>

        {/* Reverse tabbing must clear both the sticky header and the wrapped Trader status. */}
        <main className="ws-main w-full flex-1 px-4 py-6">
          <div className="ws-main-inner mx-auto">
            <Outlet />
          </div>
        </main>

        <footer className="ws-shell-footer border-t border-line px-4 py-4">
          <p className="ws-footer-copy mx-auto text-xs leading-relaxed text-faint">
            <span className="font-medium text-muted">
              {t("disclaimer.title")}.{" "}
            </span>
            {t("disclaimer.long")}
          </p>
        </footer>
      </div>
    </div>
  );
}

function LocaleSwitch({
  locale,
  onChange,
  label,
}: {
  locale: Locale;
  onChange: (next: Locale) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="ws-locale-switch flex shrink-0 overflow-hidden rounded-md border border-line"
    >
      {(["id", "en"] as const).map((option) => (
        <button
          key={option}
          onClick={() => onChange(option)}
          aria-pressed={locale === option}
          className={`px-2 py-1 text-xs uppercase transition-colors focus-visible:-outline-offset-2 max-sm:min-h-11 max-sm:min-w-11 ${
            locale === option
              ? "bg-hover font-semibold text-ink"
              : "text-faint hover:text-muted"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
