import type { ButtonHTMLAttributes } from "react";

export function Button({
  busy = false,
  variant = "primary",
  className = "",
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: "primary" | "secondary" }) {
  return (
    <button {...props} disabled={disabled || busy} aria-busy={busy || undefined} className={`pub-button pub-button--${variant} ${className}`}>
      {children}
    </button>
  );
}
