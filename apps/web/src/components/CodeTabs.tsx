"use client";

import { useCallback, useRef, useState } from "react";
import { restSnippet, sdkSnippet } from "@/content/snippets";

const tabs = [
  { id: "rest", label: "REST" },
  { id: "sdk", label: "SDK (publishing at launch)" },
] as const;

export function CodeTabs() {
  const [active, setActive] = useState<(typeof tabs)[number]["id"]>("rest");
  const [copied, setCopied] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const code = active === "rest" ? restSnippet : sdkSnippet;

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [code]);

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
    <div className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line pr-2">
        <div role="tablist" aria-label="Integration examples" className="flex">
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
              className={`px-4 py-2.5 font-mono text-xs transition-colors duration-150 ${
                active === t.id
                  ? "border-b-2 border-accent text-fg"
                  : "border-b-2 border-transparent text-muted hover:text-fg"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={copy}
          className="rounded-md border border-line-strong px-2.5 py-1 font-mono text-[11px] text-muted transition-colors duration-150 hover:border-fg/40 hover:text-fg"
          aria-live="polite"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={active !== t.id}
          className="p-4"
        >
          <pre className="overflow-x-auto font-mono text-[13px] leading-relaxed text-fg">
            <code>{t.id === "rest" ? restSnippet : sdkSnippet}</code>
          </pre>
          {t.id === "sdk" && (
            <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
              The SDK is not published yet. The REST API is the contract.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
