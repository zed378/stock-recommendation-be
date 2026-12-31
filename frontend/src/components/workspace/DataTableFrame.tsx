import type { ReactNode } from "react";
import "./patterns.css";

export type DataTableFrameProps = {
  label: string;
  children: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
};

/** The caller owns the native table, its controls and its data state. */
export function DataTableFrame({ label, children, toolbar, footer }: DataTableFrameProps) {
  return (
    <div className="ws-table-frame">
      {toolbar != null && <div className="ws-table-frame__toolbar">{toolbar}</div>}
      <div className="ws-table-frame__scroll" role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
      {footer != null && <div className="ws-table-frame__footer">{footer}</div>}
    </div>
  );
}
