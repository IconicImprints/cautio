"use client";

import { createContext, useContext, type ReactNode } from "react";

const StickyContext = createContext(false);

export function Table({
  caption,
  stickyHeader = false,
  children,
}: {
  caption?: string;
  stickyHeader?: boolean;
  children: ReactNode;
}) {
  return (
    <StickyContext.Provider value={stickyHeader}>
      <div
        className="overflow-x-auto rounded-md border border-line"
        role="region"
        aria-label={caption ?? "Data table"}
        tabIndex={0}
      >
        <table className="w-full border-collapse text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          {children}
        </table>
      </div>
    </StickyContext.Provider>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return <thead>{children}</thead>;
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function TR({ children }: { children: ReactNode }) {
  return (
    <tr className="border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-raised">
      {children}
    </tr>
  );
}

export function TH({
  children,
  sticky,
  className = "",
}: {
  children?: ReactNode;
  sticky?: boolean;
  className?: string;
}) {
  const ctxSticky = useContext(StickyContext);
  const isSticky = sticky ?? ctxSticky;
  return (
    <th
      scope="col"
      className={`px-4 py-2.5 text-left text-[12px] font-medium text-muted ${
        isSticky ? "sticky top-0 z-10 bg-panel" : "relative"
      } ${className}`}
    >
      {children}
    </th>
  );
}

export function TD({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  return <td className={`h-10 px-4 py-2 align-middle text-fg ${className}`}>{children}</td>;
}
