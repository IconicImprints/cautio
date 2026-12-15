"use client";

import { restCommand, sdkSnippet } from "@/content/snippets";
import { CopyButton } from "@/components/ui/CopyButton";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

const preClass =
  "code-soft-wrap rounded-md bg-raised px-4 py-3 font-mono text-[13px] leading-relaxed text-fg";

const items: TabItem[] = [
  {
    id: "rest",
    label: "REST",
    content: (
      <div className="flex items-start gap-3">
        <pre title={restCommand} className={`${preClass} min-w-0 flex-1`}>
          <code>{restCommand}</code>
        </pre>
        <CopyButton text={restCommand} label="Copy command" />
      </div>
    ),
  },
  {
    id: "sdk",
    label: "SDK",
    content: (
      <>
        <div className="flex items-start gap-3">
          <pre title={sdkSnippet} className={`${preClass} min-w-0 flex-1`}>
            <code>{sdkSnippet}</code>
          </pre>
          <CopyButton text={sdkSnippet} label="Copy snippet" />
        </div>
        <p className="mt-3 text-[13px] text-muted">
          SDK publishing at launch. The REST API is the contract.
        </p>
      </>
    ),
  },
];

export function CommandTabs() {
  return (
    <Tabs
      items={items}
      label="Integration examples"
      idPrefix="cmd"
      equalHeight
    />
  );
}
