import { useEffect, useRef } from "react";

// A review and a password dialog can unmount in either order. Only the last one restores scrolling.
let scrollLocks = 0;
let overflowBeforeLock = "";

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

function controls(panel: HTMLElement) {
  const selector = 'button, [href], input, select, textarea, [tabindex]';
  return Array.from(panel.querySelectorAll<HTMLElement>(selector))
    .filter((el) => el.tabIndex >= 0 && !el.matches(':disabled, [type="hidden"]') && !el.closest("[hidden], [inert]"));
}

export function useDialogFocus(open: boolean, onClose: () => void, opener?: Element | null) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    const previous = opener ?? document.activeElement;
    lockScroll();
    if (!element.contains(document.activeElement)) controls(element)[0]?.focus();
    return () => {
      unlockScroll();
      if (document.activeElement === document.body && previous instanceof HTMLElement) previous.focus();
    };
  }, [open, opener]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" && event.key !== "Escape") return;
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (!panel.current || panel.current !== dialogs[dialogs.length - 1]) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      const buttons = controls(panel.current);
      const first = buttons[0];
      const last = buttons.at(-1);
      if (!panel.current.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return panel;
}
