"use client";

import { useCallback, useRef, useState } from "react";
import { restCommand, sdkSnippet } from "@/content/snippets";

const tabs = [
  { id: "rest", label: "REST" },
  { id: "sdk", label: "SDK" },
] as const;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [text]);

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy command"}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper text-ink transition-colors duration-150 hover:bg-white"
    >
      {copied ? (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M2 6.5l2.5 2.5L10 3.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M8 4V2.5A1.5 1.5 0 0 0 6.5 1h-4A1.5 1.5 0 0 0 1 2.5v4A1.5 1.5 0 0 0 2.5 8H4" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )}
    </button>
  );
}

export function CommandTabs() {
  const [active, setActive] = useState<(typeof tabs)[number]["id"]>("rest");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      setActive(tabs[next].id);
      tabRefs.current[next]?.focus();
    }
  };

  return (
    <div>
      <div role="tablist" aria-label="Integration examples" className="flex items-center gap-5">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            onClick={() => setActive(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`pb-1 font-mono text-[13px] transition-colors duration-150 ${
              active === t.id
                ? "border-b border-fg text-fg"
                : "border-b border-transparent text-muted hover:text-fg"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={active !== t.id}
          className="mt-5"
        >
          {t.id === "rest" ? (
            <div className="flex items-center gap-3 rounded-md bg-raised py-2.5 pl-4 pr-2.5">
              <code
                title={restCommand}
                className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg"
              >
                {restCommand}
              </code>
              <CopyButton text={restCommand} />
            </div>
          ) : (
            <>
              <div className="rounded-md bg-raised px-4 py-3">
                <pre className="overflow-x-auto font-mono text-[13px] leading-relaxed text-fg">
                  <code>{sdkSnippet}</code>
                </pre>
              </div>
              <p className="mt-3 text-[13px] text-muted">
                SDK publishing at launch. The REST API is the contract.
              </p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
