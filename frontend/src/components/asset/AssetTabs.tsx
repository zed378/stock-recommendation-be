import { useEffect, useRef, type KeyboardEvent } from "react";
import { assetTabId, assetTabPanelId, type AssetTab } from "./types";

export interface AssetTabItem {
  id: AssetTab;
  label: string;
}

/**
 * Keyboard-operable ARIA tab bar that scrolls internally so narrow screens never overflow.
 */
export function AssetTabs({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: AssetTabItem[];
  active: AssetTab;
  onChange: (id: AssetTab) => void;
  label: string;
}) {
  const buttonRefs = useRef<Partial<Record<AssetTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    // Optional call because jsdom omits scrollIntoView.
    buttonRefs.current[active]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active]);

  const moveTo = (index: number) => {
    const target = tabs[(index + tabs.length) % tabs.length];
    if (!target) return;
    onChange(target.id);
    buttonRefs.current[target.id]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveTo(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveTo(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveTo(tabs.length - 1);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-1 overflow-x-auto overscroll-x-contain border-b border-line"
    >
      {tabs.map((item, index) => {
        const selected = active === item.id;
        return (
          <button
            key={item.id}
            ref={(node) => {
              buttonRefs.current[item.id] = node;
            }}
            id={assetTabId(item.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={assetTabPanelId(item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition-colors sm:py-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rise ${
              selected ? "border-rise text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
