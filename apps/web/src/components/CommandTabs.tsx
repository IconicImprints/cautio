"use client";

import { restCommand, sdkSnippet } from "@/content/snippets";
import { CopyButton } from "@/components/ui/CopyButton";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

const items: TabItem[] = [
  {
    id: "rest",
    label: "REST",
    content: (
      <div className="flex items-center gap-3 rounded-md bg-raised py-2.5 pl-4 pr-2.5">
        <code
          title={restCommand}
          className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg"
        >
          {restCommand}
        </code>
        <CopyButton text={restCommand} label="Copy command" />
      </div>
    ),
  },
  {
    id: "sdk",
    label: "SDK",
    content: (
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
    ),
  },
];

export function CommandTabs() {
  return <Tabs items={items} label="Integration examples" idPrefix="cmd" />;
}
