import type { ReactNode } from "react";

export function Card({
  title,
  actions,
  footer,
  children,
  className = "",
}: {
  title?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-line bg-panel ${className}`}
    >
      {(title || actions) && (
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <h3 className="text-sm font-medium text-fg">{title}</h3>
          {actions}
        </header>
      )}
      <div className="px-5 py-4 text-sm text-muted">{children}</div>
      {footer && (
        <footer className="border-t border-line px-5 py-3 text-[13px] text-muted">
          {footer}
        </footer>
      )}
    </section>
  );
}
