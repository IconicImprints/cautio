import type { ReactNode } from "react";

const tones = {
  neutral: "border-line bg-raised text-muted",
  success: "border-ok/30 bg-ok/10 text-ok",
  warning: "border-warn/30 bg-warn/10 text-warn",
  critical: "border-crit/30 bg-crit/10 text-crit",
  info: "border-accent/30 bg-accent/10 text-accent",
} as const;

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] leading-5 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

const dotTones = {
  neutral: "bg-muted",
  success: "bg-ok",
  warning: "bg-warn",
  critical: "bg-crit",
  info: "bg-accent",
} as const;

export function SeverityDot({
  tone = "neutral",
  label,
}: {
  tone?: keyof typeof dotTones;
  label?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-block h-1.5 w-1.5 rounded-full ${dotTones[tone]}`}
    />
  );
}
