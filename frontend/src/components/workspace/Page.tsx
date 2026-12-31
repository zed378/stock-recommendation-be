import type { ReactNode } from "react";
import "./shell.css";

export type PageWidth = "wide" | "reading";

export type PageLayoutProps = {
  children: ReactNode;
  width?: PageWidth;
};

/** Width and vertical rhythm inside the shell's single main landmark. */
export function PageLayout({ children, width = "wide" }: PageLayoutProps) {
  return <div className={`ws-page ws-page--${width}`}>{children}</div>;
}

export type PageHeaderProps = {
  title: string;
  description?: ReactNode;
  context?: ReactNode;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, description, context, breadcrumb, actions }: PageHeaderProps) {
  return (
    <div className="ws-page-header">
      {breadcrumb && <div className="ws-page-header__breadcrumb">{breadcrumb}</div>}
      <div className="ws-page-header__row">
        <div className="ws-page-header__copy">
          <h1 className="ws-page-header__title">{title}</h1>
          {description && <div className="ws-page-header__description">{description}</div>}
          {context && <div className="ws-page-header__context">{context}</div>}
        </div>
        {actions && <div className="ws-page-header__actions">{actions}</div>}
      </div>
    </div>
  );
}
