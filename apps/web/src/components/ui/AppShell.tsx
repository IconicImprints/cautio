"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Logo } from "@/components/Logo";

export type AppShellNavItem = {
  label: string;
  href: string;
  /** Force active state; otherwise derived from the current pathname. */
  active?: boolean;
};

export function AppShell({
  navItems,
  projectSwitcher,
  accountMenu,
  children,
}: {
  navItems: AppShellNavItem[];
  projectSwitcher?: ReactNode;
  accountMenu?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const closeDrawer = useCallback((restoreFocus = false) => {
    setDrawerOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const first = drawerRef.current?.querySelector<HTMLElement>("a, button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeDrawer(true);
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          "a, button",
        );
        if (focusables.length === 0) return;
        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (!firstEl || !lastEl) return;
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen, closeDrawer]);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-4">
        <Link href="/" aria-label="Cautio home" className="rounded">
          <Logo />
        </Link>
      </div>
      {projectSwitcher && <div className="px-3 pt-3">{projectSwitcher}</div>}
      <nav aria-label="App" className="mt-4 flex-1 px-3">
        <ul className="flex flex-col gap-0.5">
          {navItems.map((item) => {
            const isActive =
              item.active ??
              (pathname != null &&
                (pathname === item.href ||
                  pathname.startsWith(`${item.href}/`)));
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => closeDrawer()}
                  className={`block rounded-md px-3 py-2 text-sm transition-colors duration-150 ${
                    isActive
                      ? "bg-raised text-fg"
                      : "text-muted hover:bg-raised hover:text-fg"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-raised focus:px-4 focus:py-2 focus:text-sm focus:text-fg"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 border-r border-line bg-base md:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div
          id="app-drawer"
          ref={drawerRef}
          className="fixed inset-0 z-40 bg-base md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => closeDrawer(true)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-md text-fg"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          {sidebar}
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-line bg-base px-4 md:px-6">
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="app-drawer"
            aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
            onClick={() => (drawerOpen ? closeDrawer(true) : setDrawerOpen(true))}
            className="flex h-9 w-9 items-center justify-center rounded-md text-fg md:hidden"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <div className="min-w-0 flex-1 md:hidden">{projectSwitcher}</div>
          <div className="ml-auto flex items-center gap-3">
            {accountMenu}
          </div>
        </header>
        <main id="app-main" className="flex-1 px-4 py-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
