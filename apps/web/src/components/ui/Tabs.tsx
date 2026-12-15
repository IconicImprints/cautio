"use client";

import { useRef, useState, type ReactNode } from "react";

export type TabItem = {
  id: string;
  label: string;
  content: ReactNode;
};

export function Tabs({
  items,
  label,
  idPrefix = "ui-tabs",
  className = "",
  equalHeight = false,
}: {
  items: TabItem[];
  label: string;
  idPrefix?: string;
  className?: string;
  /** Stack panels in one grid cell so the tallest panel sets the height. */
  equalHeight?: boolean;
}) {
  const [active, setActive] = useState(items[0]?.id ?? "");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % items.length;
    if (e.key === "ArrowLeft") next = (index - 1 + items.length) % items.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      const item = items[next];
      if (!item) return;
      setActive(item.id);
      tabRefs.current[next]?.focus();
    }
  };

  return (
    <div className={className}>
      <div role="tablist" aria-label={label} className="flex items-center gap-5">
        {items.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            onClick={() => setActive(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`pb-1 font-mono text-[13px] transition-colors duration-150 ${
              active === t.id
                ? "border-b border-fg text-fg"
                : "border-b border-transparent text-muted hover:text-fg"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={equalHeight ? "mt-5 grid" : "contents"}>
        {items.map((t) => {
          const isActive = active === t.id;
          return (
            <div
              key={t.id}
              role="tabpanel"
              id={`${idPrefix}-panel-${t.id}`}
              aria-labelledby={`${idPrefix}-tab-${t.id}`}
              hidden={!equalHeight && !isActive}
              aria-hidden={equalHeight && !isActive ? true : undefined}
              inert={equalHeight && !isActive ? true : undefined}
              className={
                equalHeight
                  ? ["col-start-1", "row-start-1", isActive ? "" : "invisible"].join(" ")
                  : "mt-5"
              }
            >
              {t.content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
