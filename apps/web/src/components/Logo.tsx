export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="text-accent"
      >
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="44 13"
          transform="rotate(38 12 12)"
        />
        <circle cx="12" cy="12" r="2.6" fill="currentColor" />
      </svg>
      <span className="text-[15px] font-medium tracking-tight text-fg">
        Cautio
      </span>
    </span>
  );
}
