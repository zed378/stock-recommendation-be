import type { IChartApi } from "lightweight-charts";

export function syncChartMotion(chart: IChartApi) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (!reduced) return;

  const update = () => chart.applyOptions({ kineticScroll: { touch: !reduced.matches } });
  const onChange = () => {
    update();
    if (reduced.matches) {
      // Disabling inertia only affects future swipes. Stop an ongoing glide at its current offset.
      const scale = chart.timeScale();
      scale.scrollToPosition(scale.scrollPosition(), false);
    }
  };
  update();
  reduced.addEventListener("change", onChange);
  return () => reduced.removeEventListener("change", onChange);
}
