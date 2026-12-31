import type { ReactNode } from "react";
import "./patterns.css";

export type StatusBadgeProps = {
  tone: "neutral" | "positive" | "negative" | "warning" | "info";
  children: ReactNode;
};

/** Domain adapters supply the words and choose what each tone means. */
export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <span className="ws-status-badge" data-tone={tone}>{children}</span>;
}
