import { CopyButton } from "./CopyButton";

export function CodeBlock({
  code,
  label = "Copy code",
  className = "",
}: {
  code: string;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex items-start gap-3 rounded-md bg-raised p-4 ${className}`}>
      <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[13px] leading-relaxed text-fg">
        <code>{code}</code>
      </pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}
