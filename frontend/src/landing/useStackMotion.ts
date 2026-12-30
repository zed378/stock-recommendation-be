import { useEffect, type RefObject } from "react";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function useStackMotion(
  target: RefObject<HTMLElement | null>,
  region: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const el = target.current;
    const zone = region.current;
    if (!el || !zone || !window.matchMedia) return;

    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const fine = window.matchMedia("(pointer: fine)");
    let frame = 0;
    let pointer: PointerEvent | null = null;

    // Scroll and pointer events can arrive in the same frame. Read the hero's bounds once for both.
    const draw = () => {
      frame = 0;
      const box = zone.getBoundingClientRect();
      const progress = clamp(-box.top / Math.max(box.height * 0.42, 1), 0, 1);
      const x = pointer ? (pointer.clientX - box.left) / box.width - 0.5 : 0;
      const y = pointer ? (pointer.clientY - box.top) / box.height - 0.5 : 0;
      el.style.setProperty("--p", String(0.3 + progress * 0.7));
      el.style.setProperty("--rx", String(clamp(-y * 7, -4, 4)));
      el.style.setProperty("--ry", String(clamp(x * 9, -5, 5)));
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const onPointer = (event: PointerEvent) => {
      pointer = event.type === "pointermove" && event.pointerType !== "touch" ? event : null;
      schedule();
    };

    const stop = () => {
      window.removeEventListener("scroll", schedule);
      zone.removeEventListener("pointermove", onPointer);
      zone.removeEventListener("pointerleave", onPointer);
      cancelAnimationFrame(frame);
      frame = 0;
      pointer = null;
      for (const property of ["--p", "--rx", "--ry"]) el.style.removeProperty(property);
    };

    const sync = () => {
      stop();
      if (!motion.matches) return;
      draw();
      window.addEventListener("scroll", schedule, { passive: true });
      if (fine.matches) {
        zone.addEventListener("pointermove", onPointer);
        zone.addEventListener("pointerleave", onPointer);
      }
    };
    sync();
    motion.addEventListener("change", sync);
    fine.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      fine.removeEventListener("change", sync);
      stop();
    };
  }, [target, region]);
}
