"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { navLinks } from "@/content/site";
import { Logo } from "./Logo";

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const first = drawerRef.current?.querySelector<HTMLElement>("a, button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeMenu(true);
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          "a, button",
        );
        if (focusables.length === 0) return;
        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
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
  }, [open, closeMenu]);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
        scrolled || open ? "border-line bg-base/95" : "border-transparent"
      }`}
    >
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 max-w-[1080px] items-center justify-between px-6 md:px-10"
      >
        <Link href="/" aria-label="Cautio home" className="rounded">
          <Logo />
        </Link>

        <ul className="hidden items-center gap-7 md:flex">
          {navLinks.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="text-sm text-muted transition-colors duration-150 hover:text-fg"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-5 md:flex">
          <Link
            href="/login"
            className="text-sm text-muted transition-colors duration-150 hover:text-fg"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-fg px-4 py-1.5 text-sm font-medium text-base transition-colors duration-150 hover:bg-white"
          >
            Start free
          </Link>
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => (open ? closeMenu(true) : setOpen(true))}
          className="flex h-10 w-10 items-center justify-center rounded-md text-fg md:hidden"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            {open ? (
              <path
                d="M5 5l10 10M15 5L5 15"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M3 6h14M3 10h14M3 14h14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>
      </nav>

      {open && (
        <div
          id="mobile-menu"
          ref={drawerRef}
          className="border-t border-line bg-base px-6 pb-6 pt-2 md:hidden"
        >
          <ul className="flex flex-col">
            {navLinks.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  onClick={() => closeMenu()}
                  className="block py-3 text-[15px] text-fg"
                >
                  {l.label}
                </a>
              </li>
            ))}
            <li className="mt-3 flex flex-col gap-3 border-t border-line pt-4">
              <Link
                href="/login"
                onClick={() => closeMenu()}
                className="text-[15px] text-muted"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                onClick={() => closeMenu()}
                className="w-fit rounded-full bg-fg px-4 py-1.5 text-sm font-medium text-base"
              >
                Start free
              </Link>
            </li>
          </ul>
        </div>
      )}
    </header>
  );
}
