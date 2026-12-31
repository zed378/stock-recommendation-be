import { useId, type ReactNode } from "react";
import "./patterns.css";

export type ChartFrameProps = {
  title: string;
  description?: string;
  children: ReactNode;
  meta?: ReactNode;
  legend?: ReactNode;
  fallback?: ReactNode;
};

/** Availability is explicit: a supplied fallback replaces only the chart content. */
export function ChartFrame({ title, description, children, meta, legend, fallback }: ChartFrameProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;

  return (
    <section
      className="ws-chart-frame"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
    >
      <header className="ws-chart-frame__header">
        <div className="ws-chart-frame__context">
          <h2 id={titleId} className="ws-chart-frame__title">{title}</h2>
          {description && <p id={descriptionId} className="ws-chart-frame__description">{description}</p>}
        </div>
        {meta != null && <div className="ws-chart-frame__meta">{meta}</div>}
      </header>
      {legend != null && <div className="ws-chart-frame__legend">{legend}</div>}
      <div className={fallback != null ? "ws-chart-frame__fallback" : "ws-chart-frame__content"}>
        {fallback != null ? fallback : children}
      </div>
    </section>
  );
}
