import type { ReactNode } from "react";

export const whitePill =
  "inline-flex h-[43px] items-center justify-center rounded-full bg-paper px-[22px] text-base text-ink transition-colors duration-150 hover:bg-white";

export const secondaryPill =
  "inline-flex h-[43px] items-center justify-center rounded-full border border-line-strong px-[22px] text-base text-fg transition-colors duration-150 hover:border-fg/50";

export function SectionHead({
  eyebrow,
  line1,
  line2,
}: {
  eyebrow: string;
  line1: string;
  line2: string;
}) {
  return (
    <div>
      <p className="text-[13px] text-muted">{eyebrow}</p>
      <h2 className="mt-3 text-[clamp(26px,2.6vw,36px)] font-normal leading-[1.2] tracking-[-0.02em]">
        <span className="block text-fg">{line1}</span>
        <span className="block text-muted">{line2}</span>
      </h2>
    </div>
  );
}

export function LearnMore({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="text-[14px] text-accent transition-colors duration-150 hover:text-fg"
    >
      See how it works →
    </a>
  );
}

export function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M2.5 7.5l3 3 6-7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DashIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3.5 7h7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type { ReactNode };
