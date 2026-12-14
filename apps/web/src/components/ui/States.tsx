import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-line-strong px-6 py-12 text-center">
      <p className="text-sm font-medium text-fg">{title}</p>
      <p className="max-w-sm text-sm text-muted">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message = "We couldn't load this. Try again.",
  errorId,
  onRetry,
  retryLabel = "Try again",
}: {
  title?: string;
  message?: string;
  errorId?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-md border border-crit/30 bg-crit/5 px-6 py-12 text-center"
    >
      <p className="text-sm font-medium text-fg">{title}</p>
      <p className="max-w-sm text-sm text-muted">{message}</p>
      {errorId && (
        <p className="font-mono text-[12px] text-dim">Error ID: {errorId}</p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 flex h-9 items-center rounded-full border border-line-strong px-5 text-sm text-fg transition-colors duration-150 hover:border-fg/50 hover:bg-raised"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}
