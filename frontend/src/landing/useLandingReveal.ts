import { useEffect, useRef } from "react";

/** Progressive enhancement: prerendered content stays readable without motion or JS. */
export function useLandingReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia || !window.IntersectionObserver) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const targets = root.current?.querySelectorAll<HTMLElement>(
      ".lp-section-heading, .lp-editorial-grid, .lp-preview-reserved, .lp-workflow-list li, .lp-ai-context, .lp-closing-grid, .lp-wrap > .lp-section-art",
    );
    if (!targets) return;
    const show = (node: HTMLElement) => { node.dataset.reveal = "visible"; };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        show(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -32px 0px", threshold: 0.05 });
    const revealAll = () => {
      if (preference.matches) { observer.disconnect(); targets.forEach(show); }
    };
    targets.forEach(node => {
      if (preference.matches || node.getBoundingClientRect().top < window.innerHeight) show(node);
      else { node.dataset.reveal = "pending"; observer.observe(node); }
    });
    // A keyboard user can reach a control before its section intersects the viewport.
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element) {
        const node = event.target.closest<HTMLElement>("[data-reveal='pending']");
        if (node) { show(node); observer.unobserve(node); }
      }
    };
    const element = root.current;
    element?.addEventListener("focusin", focus);
    preference.addEventListener("change", revealAll);
    return () => {
      observer.disconnect();
      targets.forEach(show);
      element?.removeEventListener("focusin", focus);
      preference.removeEventListener("change", revealAll);
    };
  }, []);
  return root;
}
