type Scene = "preview" | "research" | "workflow" | "intelligence" | "portfolio" | "evidence" | "limits" | "closing";

/** Original diagrams supplement the adjacent copy; they carry no market data. */
export function SectionIllustration({ scene }: { scene: Scene }) {
  return <div className="lp-section-art" data-scene={scene} aria-hidden="true"><svg viewBox="0 0 400 184" focusable="false"><use href={`/illustrations/${scene}.svg#scene`} /></svg></div>;
}
