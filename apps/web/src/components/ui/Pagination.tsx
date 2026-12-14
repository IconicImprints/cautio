"use client";

export function Pagination({
  page,
  pageCount,
  onPageChange,
  label = "Pagination",
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  return (
    <nav aria-label={label} className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg transition-colors duration-150 hover:border-fg/50 hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40"
      >
        Previous
      </button>
      <span className="text-[13px] text-muted" aria-live="polite">
        Page {page} of {pageCount}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= pageCount}
        className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg transition-colors duration-150 hover:border-fg/50 hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next
      </button>
    </nav>
  );
}
