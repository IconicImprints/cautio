export function Skeleton({
  variant = "text",
  lines = 1,
  className = "",
}: {
  variant?: "text" | "block" | "table-row";
  lines?: number;
  className?: string;
}) {
  if (variant === "table-row") {
    return (
      <div className={`flex h-10 items-center gap-4 px-4 ${className}`}>
        {[70, 45, 55].map((w, i) => (
          <span
            key={i}
            className="skeleton h-3 rounded"
            style={{ width: `${w}%` }}
          />
        ))}
      </div>
    );
  }

  if (variant === "block") {
    return <div className={`skeleton min-h-24 rounded-md ${className}`} />;
  }

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <span
          key={i}
          className="skeleton h-3.5 rounded"
          style={{ width: i === lines - 1 ? "60%" : "100%" }}
        />
      ))}
    </div>
  );
}
