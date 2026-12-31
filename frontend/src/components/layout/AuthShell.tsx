import type { ReactNode } from "react";
import { AuthBrandPanel } from "./AuthBrandPanel";
import "./auth.css";

export function AuthShell({ children }: { children: ReactNode }) {
  return <div className="public-page auth-shell"><AuthBrandPanel />{children}</div>;
}
