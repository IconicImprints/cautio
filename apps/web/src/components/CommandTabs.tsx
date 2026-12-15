"use client";

import { restCommand, sdkSnippet, supabaseSnippet } from "@/content/snippets";
import { CopyButton } from "@/components/ui/CopyButton";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

const preClass =
  "code-soft-wrap rounded-md bg-raised px-4 py-3 font-mono text-[12.5px] leading-[1.5] text-fg";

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
      <div className="flex items-start gap-3">
        <pre title={sdkSnippet} className={`${preClass} min-w-0 flex-1`}>
          <code>{sdkSnippet}</code>
        </pre>
        <CopyButton text={sdkSnippet} label="Copy snippet" />
      </div>
    ),
  },
  {
    id: "supabase",
    label: "Supabase",
    content: (
      <div className="flex items-start gap-3">
        <pre title={supabaseSnippet} className={`${preClass} min-w-0 flex-1`}>
          <code>{supabaseSnippet}</code>
        </pre>
        <CopyButton text={supabaseSnippet} label="Copy snippet" />
      </div>
    ),
  },
];

export function CommandTabs() {
  return (
    <div data-command-tabs>
      <Tabs
        items={items}
        label="Integration examples"
        idPrefix="cmd"
        equalHeight
      />
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        Server-side only · cau_ keys · SDK: GitHub prerelease
      </p>
    </div>
  );
}
