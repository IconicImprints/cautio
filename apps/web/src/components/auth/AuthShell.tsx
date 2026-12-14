import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";

/** Centred card layout for auth pages: logo home link, no marketing nav. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center justify-center px-6 py-16"
    >
      <Link href="/" aria-label="Cautio home" className="rounded">
        <Logo />
      </Link>
      <div className="mt-10 w-full max-w-[380px] rounded-xl border border-line bg-panel p-8">
        <h1 className="text-lg font-medium text-fg">{title}</h1>
        {subtitle && (
          <p className="mt-2 text-sm leading-[1.6] text-muted">{subtitle}</p>
        )}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
