import { envSnippet } from "@/content/snippets";
import { CodeTabs } from "./CodeTabs";
import { Reveal } from "./Reveal";

export function Integrate() {
  return (
    <section
      id="product"
      className="mx-auto max-w-[1080px] scroll-mt-20 px-6 py-24 md:px-10 md:py-[120px]"
    >
      <Reveal>
        <p className="text-[13px] text-muted">Integration</p>
        <h2 className="mt-4 max-w-[640px] text-[32px] font-medium leading-[1.1] tracking-[-0.03em] text-fg md:text-[40px]">
          <span className="block">Add a few lines to your server.</span>
          <span className="block text-muted">Cautio does the rest.</span>
        </h2>
      </Reveal>

      <div className="mt-12 grid gap-10 md:grid-cols-2 md:gap-14">
        <Reveal className="min-w-0">
          <div className="overflow-hidden rounded-lg border border-line bg-panel p-4">
            <p className="font-mono text-xs text-muted">.env</p>
            <pre className="mt-2 overflow-x-auto font-mono text-[13px] leading-relaxed text-fg">
              <code>{envSnippet}</code>
            </pre>
          </div>
          <p className="mt-4 text-[15px] leading-[1.6] text-muted">
            Your server reads two variables:{" "}
            <code className="font-mono text-[13px] text-fg">
              CAUTIO_SECRET_KEY
            </code>{" "}
            and{" "}
            <code className="font-mono text-[13px] text-fg">
              CAUTIO_API_URL
            </code>
            . Server-side only. Never put the key in browser code.
          </p>
        </Reveal>
        <Reveal delay={80} className="min-w-0">
          <CodeTabs />
        </Reveal>
      </div>
    </section>
  );
}
