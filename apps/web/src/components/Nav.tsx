"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { navLinks, site } from "@/content/site";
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
  }, [open, closeMenu]);

  return (
    <header
      className={`sticky top-0 z-40 bg-base transition-colors duration-200 ${
        scrolled || open ? "border-b border-line" : "border-b border-transparent"
      }`}
    >
      <nav
        aria-label="Main"
        className="mx-auto grid h-[52px] max-w-[1320px] grid-cols-[1fr_auto_1fr] items-center px-6 md:px-10"
      >
        <div className="justify-self-start">
          <Link href="/" aria-label="Cautio home" className="rounded">
            <Logo />
          </Link>
        </div>

        <ul className="hidden items-center gap-7 justify-self-center md:flex">
          {navLinks.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="text-[15px] text-fg transition-colors duration-150 hover:text-muted"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center justify-end gap-4 md:flex">
          <Link
            href="/login"
            className="text-[15px] text-fg transition-colors duration-150 hover:text-muted"
          >
            Sign in
          </Link>
          <a
            href={site.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-7 items-center rounded-full border border-line-strong px-3.5 text-[13px] text-fg transition-colors duration-150 hover:border-fg/40"
          >
            GitHub
          </a>
          <Link
            href="/signup"
            className="flex h-[43px] items-center rounded-full bg-paper px-[22px] text-base text-ink transition-colors duration-150 hover:bg-white"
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
          className="flex h-10 w-10 items-center justify-center justify-self-end rounded-md text-fg md:hidden"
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
                className="text-[15px] text-fg"
              >
                Sign in
              </Link>
              <a
                href={site.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => closeMenu()}
                className="w-fit rounded-full border border-line-strong px-4 py-2 text-sm text-fg"
              >
                GitHub
              </a>
              <Link
                href="/signup"
                onClick={() => closeMenu()}
                className="flex h-[43px] w-fit items-center rounded-full bg-paper px-[22px] text-base text-ink"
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
