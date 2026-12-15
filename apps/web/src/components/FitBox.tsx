"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Scales its single child down to fit the fixed-height box. Used for the
 * landing media illustration on small screens where the panel is capped.
 */
export function FitBox({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const o = outer.current;
      const i = inner.current;
      if (!o || !i) return;
      const w = i.offsetWidth;
      const h = i.offsetHeight;
      if (!w || !h) return;
      const s = Math.min(1, o.clientWidth / w, o.clientHeight / h);
      setScale(s);
      setHeight(h * s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (outer.current) ro.observe(outer.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={outer}
      className={`flex items-center justify-center overflow-hidden ${className}`}
    >
      <div className="w-full" style={{ height: height ?? undefined }}>
        <div
          ref={inner}
          className="w-full"
          style={{
            transform: `scale(${scale})`,
            transformOrigin: "top center",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
