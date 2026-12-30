import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/i18n/context";

/** Small shared pieces, kept in one file so the pages stay about their subject. */

let scrollLocks = 0;
let overflowBeforeLock = "";

/**
 * Stop the page behind a dialog from scrolling, for as long as any dialog is open.
 *
 * Each dialog used to save `body.style.overflow` when it opened and put that value back when it
 * closed. With two dialogs open at once (a review dialog and the password dialog above it) the
 * second one saved "hidden", the two were removed in the order they were mounted, and the last
 * one to clean up restored "hidden": the page stayed locked after every dialog was gone, and only
 * a reload brought scrolling back. A count of open dialogs fixes that for any order and any
 * number: the original value is saved by the first and restored by the last.
 */
export function lockScroll(): void {
  if (scrollLocks === 0) {
    overflowBeforeLock = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLocks += 1;
}

export function unlockScroll(): void {
  if (scrollLocks === 0) return;
  scrollLocks -= 1;
  if (scrollLocks === 0) document.body.style.overflow = overflowBeforeLock;
}

/**
 * A dialog rendered by the application rather than by the browser.
 *
 * `confirm()` and `prompt()` were doing this job and doing it badly: they
 * announce the *domain name* rather than the product, they cannot be styled so
 * they arrive as a bright system panel over a dark interface, some browsers let
 * a user suppress them permanently - which silently turns "delete" into a
 * no-op - and `prompt()` can only ever return free text, so "move to which
 * category?" asked people to retype a name the app already knew.
 *
 * Rendered through a portal so an ancestor's `overflow: hidden` or stacking
 * context cannot clip it - the group cards this is opened from have both.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // Captured before commit so a child's `autoFocus` (e.g. ConfirmDialog's Cancel)
  // does not overwrite the trigger element that opened the dialog.
  const [previousFocus] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      // Keep focus inside while it is open. Without this, tabbing walks into
      // the page behind - which is still there, still clickable-looking, and
      // now the keyboard is somewhere the user cannot see.
      const focusable = panel.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // The page behind must not scroll under the dialog: a scrollbar that still
  // works reads as though the dialog is optional. Counted, not saved per dialog,
  // and kept apart from the key handler (whose effect re-runs whenever `onClose`
  // changes identity): see `lockScroll`.
  useEffect(() => {
    lockScroll();
    return () => {
      unlockScroll();
      // Skip focus restore during StrictMode's dev-only effect remount when the panel stays mounted.
      if (!panel.current?.isConnected && previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, [previousFocus]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      // Only a click that both starts and ends on the backdrop closes it.
      // Otherwise a drag that begins on the text and releases outside - which
      // is how anyone selects to the end of a line - dismisses the dialog.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? "max-w-3xl" : "max-w-md"} overflow-hidden rounded-lg border border-line bg-raised shadow-xl`}
      >
        <header className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-medium text-ink">{title}</h2>
        </header>
        <div className={`${wide ? "max-h-[65dvh] overflow-y-auto" : ""} px-4 py-4 text-sm text-muted`}>{children}</div>
        {footer && (
          <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The two-button case: state what will happen, then let it happen or not.
 *
 * `destructive` picks the danger styling. Focus lands on cancel either way.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive = false,
  busy = false,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  const { t } = useI18n();

  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          {/* Cancel takes focus, not confirm. A dialog that deletes on Enter
              turns a stray keystroke into data loss. */}
          <Button variant="ghost" onClick={onCancel} disabled={busy} autoFocus>
            {t("common.cancel")}
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            onClick={onConfirm}
            busy={busy}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="leading-relaxed">{message}</p>
    </Modal>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-line bg-raised ${className}`}
    >
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          {typeof title === "string" ? (
            <h2 className="text-sm font-medium text-ink">{title}</h2>
          ) : (
            title
          )}
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  busy = false,
  children,
  className = "",
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger";
  size?: "sm" | "md";
  busy?: boolean;
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-md font-medium " +
    "transition-colors disabled:cursor-not-allowed disabled:opacity-50 " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise";
  // `max-sm:min-h-11` is 44px: the tap-target minimum on a phone. From `sm` up the controls
  // keep their compact desktop height.
  const sizes = {
    sm: "px-2.5 py-1 text-xs max-sm:min-h-11",
    md: "px-3.5 py-2 text-sm max-sm:min-h-11",
  };
  const variants = {
    primary:
      "bg-rise/15 text-rise border border-rise/30 hover:bg-rise/25 hover:border-rise/60 hover:text-ink",
    ghost: "bg-transparent text-muted border border-line hover:bg-hover hover:text-ink",
    danger:
      "bg-transparent text-fall border border-fall/40 hover:bg-fall/10 hover:border-fall/60 hover:text-ink",
  };
  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      disabled={disabled || busy}
      {...rest}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-3 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  );
}

/**
 * The hit area of a ticker link inside a list, on phones.
 *
 * The link is a few characters of inline text (about 31x20). Padding grows it to a 44px target and the
 * matching negative margin gives the space back, so a row keeps its height and its baseline; measured on
 * `/picks` at 375px, the links go from 31x20 to 47x44 and no row or page height changes. From `sm` up
 * nothing applies.
 */
export const tickerLinkHitArea = "max-sm:-mx-2 max-sm:-my-3 max-sm:px-2 max-sm:py-3";

export const inputClass =
  "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink max-sm:min-h-11 " +
  "placeholder:text-faint focus-visible:border-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise";

/**
 * A control that sits in a toolbar rather than in a form.
 *
 * `inputClass` is `w-full`, which is right for a field stacked in a dialog and
 * wrong for one in a row of buttons: the select grows to fill the line and
 * squeezes whatever sits beside it until its label wraps onto two lines. That
 * is what happened to "Run analysis" next to the export menu.
 */
export const inlineControlClass =
  "w-auto shrink-0 rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm max-sm:min-h-11 " +
  "text-ink focus-visible:border-rise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rise";

/**
 * An empty state that says what to do next.
 *
 * "No data" on its own is a dead end; almost every empty screen here has an
 * obvious next action, and naming it is the difference between an interface
 * that stalls and one that guides.
 */
export function Empty({
  message,
  hint,
  action,
}: {
  message: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <p className="text-sm text-muted">{message}</p>
      {hint && <p className="max-w-sm text-xs text-faint">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
      <Spinner />
      {label ?? t("common.loading")}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-fall/25 bg-fall/5 px-3 py-2.5">
      <p className="text-sm text-fall">{message}</p>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

/**
 * A short note attached to a figure, explaining what it does and does not mean.
 *
 * Used wherever a number is easy to misread - a year-to-date figure beside an
 * annual one, a confidence score that is not a probability. The caveat travels
 * with the number rather than living in documentation nobody opens.
 */
export function Caveat({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 border-l-2 border-watch/40 pl-2.5 text-xs leading-relaxed text-faint">
      {children}
    </p>
  );
}

export function Stat({
  label,
  value,
  tone = "neutral",
  mono = true,
}: {
  label: string;
  value: ReactNode;
  // `watch` is distinct from `fall` on purpose: rejected bars are worth
  // noticing and are not a failure, and colouring the two the same would make
  // every warning read as an outage.
  tone?: "neutral" | "rise" | "fall" | "watch";
  mono?: boolean;
}) {
  const tones = {
    neutral: "text-ink",
    rise: "text-rise",
    fall: "text-fall",
    watch: "text-watch",
  };
  return (
    <div>
      <dt className="text-xs text-faint">{label}</dt>
      <dd className={`mt-0.5 text-sm ${tones[tone]} ${mono ? "font-mono tnum" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
