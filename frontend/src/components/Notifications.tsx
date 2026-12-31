import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { useI18n, type MessageKey } from "@/i18n/context";
import { Empty, ErrorNote, Loading } from "@/components/primitives";
import { isMuted, playChime, setMuted, unlockAudio } from "@/audio/chime";
import { IconButton } from "@/components/workspace/IconButton";

/**
 * The notification bell and its panel.
 *
 * Two deliberate choices, both about not becoming noise:
 *
 *   * **The badge polls; the list does not.** The count is one integer from a
 *     dedicated endpoint, so keeping the badge current does not mean fetching
 *     fifty rows every half minute. The list is fetched when the panel opens.
 *   * **Nothing here says what to do.** The server writes each message as a
 *     statement of what happened, and the stance - where one exists - arrives
 *     as data in `context`. This renders it as a labelled value beside a link
 *     back to the analysis, never folded into the sentence, because a line read
 *     in two seconds without the confidence or the counter-evidence around it
 *     must not read as a call to transact.
 */

const POLL_INTERVAL = 45_000;

type Notification = {
  id: string;
  subject: string | null;
  message: string;
  status: string;
  created_at: string;
  event?: string | null;
  context?: Record<string, unknown> | null;
};

/** The event vocabulary is closed on the server, so this map can be too. */
const EVENT_LABELS: Record<string, MessageKey> = {
  analysis_ready: "notif.event.analysis_ready",
  monitoring_alert: "notif.event.monitoring_alert",
  recommendation_updated: "notif.event.recommendation_updated",
  news_ingested: "notif.event.news_ingested",
  schedule_needs_attention: "notif.event.schedule_needs_attention",
  ingestion_failed: "notif.event.ingestion_failed",
  budget_threshold_reached: "notif.event.budget_threshold_reached",
  screen_matched: "notif.event.screen_matched",
  report_ready: "notif.event.report_ready",
};

export function NotificationBell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);

  const unread = useQuery({
    queryKey: ["notifications-unread-count"],
    queryFn: async () => {
      const { data, error } = await api.GET("/notifications/unread-count");
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data?.unread ?? 0;
    },
    refetchInterval: POLL_INTERVAL,
  });

  // The count at the previous poll. `null` until the first one resolves, which
  // is what stops the app chiming for a backlog it merely *loaded* - every
  // page load would otherwise announce notifications that arrived yesterday.
  const previousCount = useRef<number | null>(null);

  useEffect(() => {
    const count = unread.data;
    if (count === undefined) return;

    const before = previousCount.current;
    previousCount.current = count;

    // Only a rise. Falling means the reader marked something read, and
    // acknowledging their own action back at them is noise.
    if (before !== null && count > before) playChime();
  }, [unread.data]);

  // The count in the browser tab, so it is visible from a tab that is not the
  // one being looked at - which is the whole situation a notification is for.
  //
  // Cleared, not left behind: this component unmounts on sign-out, and a tab
  // still claiming three unread after somebody signed out is stale in a way
  // nobody would think to question.
  useEffect(() => {
    // The module can load while the localized public title is still in the tab.
    const base = t("app.shortName");
    const count = unread.data ?? 0;
    document.title = count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [t, unread.data]);

  // The autoplay policy keeps audio suspended until the page has been
  // interacted with, and a reload resets that. Any click anywhere is a
  // sufficient gesture, so this listens once for the earliest one rather than
  // waiting for the reader to happen to touch the bell.
  useEffect(() => {
    const wake = () => unlockAudio();
    document.addEventListener("pointerdown", wake, { once: true });
    document.addEventListener("keydown", wake, { once: true });
    return () => {
      document.removeEventListener("pointerdown", wake);
      document.removeEventListener("keydown", wake);
    };
  }, []);

  // Closing on an outside click and on Escape, because a panel that only
  // closes via its own button traps anyone who opened it by accident.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        bell.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const count = unread.data ?? 0;

  return (
    <div
      ref={container}
      className="sm:relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <IconButton
        ref={bell}
        type="button"
        onClick={() => setOpen((was) => !was)}
        label={count > 0 ? t("notif.unread", { count }) : t("notif.open")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`ws-header-icon relative transition-colors max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center ${
          open ? "bg-hover text-ink" : "text-muted hover:bg-hover/60 hover:text-ink"
        }`}
      >
        <BellIcon />
        {count > 0 && (
          <span
            // The number, not just a dot: "three things happened" and "thirty
            // things happened" are different situations and deserve different
            // urgency. Capped so the badge cannot widen without limit.
            //
            // Neutral ink rather than a palette colour. Every colour in this
            // theme already means something - green is a rise, amber is a
            // `watchlist` stance - and a badge borrowing one would say
            // something about the contents it has not read.
            className="absolute right-0 -top-0.5 max-sm:right-1 max-sm:top-1 min-w-[1.05rem] rounded-full bg-ink px-1 text-[0.625rem] font-semibold leading-[1.05rem] text-surface"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </IconButton>

      {open && <NotificationPanel onClose={() => setOpen(false)} focusBell={() => bell.current?.focus()} />}
    </div>
  );
}

function NotificationPanel({ onClose, focusBell }: { onClose: () => void; focusBell: () => void }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [includeRead, setIncludeRead] = useState(false);

  const list = useQuery({
    queryKey: ["notifications", includeRead],
    queryFn: async () => {
      const { data, error } = await api.GET("/notifications", {
        params: { query: { include_read: includeRead, limit: 50 } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return (data ?? []) as Notification[];
    },
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.POST("/notifications/{notification_id}/read", {
        params: { path: { notification_id: id } },
      });
      if (error) throw new Error(errorMessage(error, t("common.error")));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/notifications/read-all");
      if (error) throw new Error(errorMessage(error, t("common.error")));
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    },
  });

  const unreadRows = (list.data ?? []).filter((row) => row.status !== "read");
  const updateError = markRead.error ?? markAllRead.error;

  return (
    <div
      role="dialog"
      aria-label={t("notif.title")}
      className="ws-notification-panel z-30 overflow-hidden rounded-lg border border-line bg-surface shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:mt-0 max-sm:w-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[min(24rem,calc(100vw-2rem))]"
    >
      <div className="ws-notification-heading flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="text-sm font-medium text-ink">{t("notif.title")}</span>
        <div className="ml-auto flex items-center gap-3 max-sm:gap-1">
          {unreadRows.length > 0 && (
            <button
              type="button"
              onClick={() => {
                focusBell();
                markRead.reset();
                markAllRead.mutate();
              }}
              disabled={markAllRead.isPending}
              className="ws-notification-action rounded px-1 text-xs text-muted transition-colors hover:text-ink disabled:opacity-50 max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
            >
              {t("notif.markAllRead")}
            </button>
          )}
          <MuteToggle />
        </div>
      </div>

      {updateError && <div role="alert"><ErrorNote message={updateError.message} /></div>}
      <div className="ws-notification-scroll max-h-104 overflow-y-auto">
        {list.isLoading && <Loading label={t("common.loading")} />}
        {list.error && (
          <ErrorNote
            message={(list.error as Error).message}
            onRetry={() => { focusBell(); list.refetch(); }}
          />
        )}
        {list.data && list.data.length === 0 && (
          <Empty message={t("notif.empty")} hint={t("notif.emptyHint")} />
        )}
        {list.data?.map((row) => (
          <NotificationRow
            key={row.id}
            notification={row}
            onRead={() => {
              focusBell();
              markAllRead.reset();
              markRead.mutate(row.id);
            }}
            onNavigate={onClose}
          />
        ))}
      </div>

      <div className="border-t border-line px-3 py-2 max-sm:py-0.5">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted max-sm:min-h-11">
          <input
            type="checkbox"
            checked={includeRead}
            onChange={(event) => setIncludeRead(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-line accent-rise"
          />
          {t("notif.showRead")}
        </label>
      </div>
    </div>
  );
}

/**
 * Turn the chime off.
 *
 * Present because a sound the reader cannot stop is a hostile feature: this
 * plays without being asked for, on a screen someone may have open all day
 * beside other work. Muting it must not mean closing the tab.
 *
 * Previewed on unmute - clicking it plays the sound, which is both a
 * confirmation that audio works at all and the only way to find out what you
 * have just switched on without waiting for something to happen.
 */
function MuteToggle() {
  const { t } = useI18n();
  const [muted, setMutedState] = useState(isMuted);

  return (
    <button
      onClick={() => {
        const next = !muted;
        setMuted(next);
        setMutedState(next);
        if (!next) {
          unlockAudio();
          playChime();
        }
      }}
      aria-pressed={muted}
      title={muted ? t("notif.unmute") : t("notif.mute")}
      aria-label={muted ? t("notif.unmute") : t("notif.mute")}
      className="rounded text-faint transition-colors hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
    >
      {muted ? <MutedIcon /> : <SoundIcon />}
    </button>
  );
}

function NotificationRow({
  notification,
  onRead,
  onNavigate,
}: {
  notification: Notification;
  onRead: () => void;
  onNavigate: () => void;
}) {
  const { t, dateTime } = useI18n();
  const context = notification.context ?? {};
  const isUnread = notification.status !== "read";

  const eventKey = notification.event ?? "";
  const label = EVENT_LABELS[eventKey] ?? "notif.event.unknown";

  const ticker = typeof context.ticker === "string" ? context.ticker : null;
  const stance = typeof context.stance === "string" ? context.stance : null;
  const confidence =
    typeof context.confidence === "number" ? context.confidence : null;

  // Where the reader goes to find the reasoning. An analysis notification
  // names one asset, so it can link straight to it; a monitoring notification
  // may cover several, so it links to the screen that lists them all.
  const destination =
    eventKey === "monitoring_alert"
      ? { to: "/monitoring", label: t("notif.openAlerts") }
      : ticker
        ? { to: `/assets/${ticker}`, label: t("notif.openAnalysis") }
        : null;

  return (
    <div
      className={`border-b border-line px-3 py-2.5 last:border-b-0 ${
        isUnread ? "bg-hover/30" : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="rounded bg-hover px-1.5 py-0.5 text-[0.6875rem] uppercase tracking-wide text-muted">
          {t(label)}
        </span>
        <span className="ml-auto text-[0.6875rem] text-faint">
          {dateTime(notification.created_at)}
        </span>
      </div>

      <p className="mt-1.5 text-sm leading-snug text-ink">{body(notification, t)}</p>

      {(stance || confidence !== null) && (
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {stance && (
            <span>
              {t("notif.stance")}:{" "}
              <span className="font-medium text-ink">{stance.replace("_", " ")}</span>
            </span>
          )}
          {confidence !== null && (
            <span>
              {t("notif.confidence")}:{" "}
              <span className="font-medium text-ink">{Math.round(confidence)}%</span>
            </span>
          )}
        </div>
      )}

      <div className="mt-2 flex items-center gap-3 text-xs">
        {destination && (
          <Link
            to={destination.to}
            onClick={onNavigate}
            className="rounded text-muted transition-colors hover:text-rise max-sm:inline-flex max-sm:min-h-11 max-sm:items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
          >
            {destination.label}
          </Link>
        )}
        {isUnread && (
          <button
            type="button"
            onClick={onRead}
            className="ml-auto rounded text-faint transition-colors hover:text-muted max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise"
          >
            {t("notif.markRead")}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The sentence, composed in the reader's language.
 *
 * The server's `message` is written once, in one language, at the moment the
 * event happened - so it cannot follow a language switch made afterwards. The
 * facts travel in `context` instead, and both languages describe the same
 * stored event from them. `message` is the fallback for an event this build
 * does not know how to phrase, which is the honest behaviour when the server
 * has grown a vocabulary the frontend has not caught up with.
 */
function body(
  notification: Notification,
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
): string {
  const context = notification.context ?? {};

  if (
    notification.event === "analysis_ready" &&
    typeof context.ticker === "string" &&
    typeof context.agents === "number"
  ) {
    return t("notif.body.analysis_ready", {
      ticker: context.ticker,
      agents: context.agents,
    });
  }

  if (
    notification.event === "monitoring_alert" &&
    typeof context.count === "number" &&
    Array.isArray(context.tickers)
  ) {
    const tickers = context.tickers.filter(
      (value): value is string => typeof value === "string",
    );
    // Truncated with the remainder stated rather than silently dropped: a list
    // of five that was really twelve reads as a smaller event than it was.
    const listed =
      tickers.length > 5
        ? `${tickers.slice(0, 5).join(", ")} +${tickers.length - 5}`
        : tickers.join(", ");
    return t("notif.body.monitoring_alert", {
      count: context.count,
      tickers: listed,
    });
  }

  if (
    notification.event === "screen_matched" &&
    typeof context.screen_name === "string" &&
    typeof context.matched === "number"
  ) {
    const tickers = Array.isArray(context.tickers)
      ? context.tickers.filter((value): value is string => typeof value === "string")
      : [];
    // The denominator travels into the sentence, for the same reason the
    // results screen shows it: "312 matched" says nothing without "of 799".
    return t("notif.body.screen_matched", {
      screen: context.screen_name,
      matched: context.matched,
      considered: typeof context.considered === "number" ? context.considered : t("common.none"),
      tickers: tickers.join(", ") || "—",
    });
  }

  return notification.message;
}

function BellIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M10 2.5a4.5 4.5 0 0 0-4.5 4.5c0 3.5-1.25 4.75-1.25 4.75h11.5S14.5 10.5 14.5 7A4.5 4.5 0 0 0 10 2.5Z" />
      <path d="M8.5 14.75a1.75 1.75 0 0 0 3 0" />
    </svg>
  );
}

/** A speaker with waves - sound is on. */
function SoundIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5"
    >
      <path d="M4 8v4h2.5L10 15V5L6.5 8H4Z" />
      <path d="M12.5 7.5a3.5 3.5 0 0 1 0 5" />
      <path d="M14.75 5.5a6.5 6.5 0 0 1 0 9" />
    </svg>
  );
}

/** The same speaker, struck through - sound is off. */
function MutedIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5"
    >
      <path d="M4 8v4h2.5L10 15V5L6.5 8H4Z" />
      <path d="m12.75 8 3.5 4" />
      <path d="m16.25 8-3.5 4" />
    </svg>
  );
}
