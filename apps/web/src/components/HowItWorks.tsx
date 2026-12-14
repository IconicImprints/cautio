import { steps } from "@/content/steps";
import { Reveal } from "./Reveal";

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-[1080px] scroll-mt-20 px-6 py-24 md:px-10 md:py-[120px]"
    >
      <Reveal>
        <p className="text-[13px] text-muted">How it works</p>
        <h2 className="mt-4 max-w-[640px] text-[32px] font-medium leading-[1.1] tracking-[-0.03em] text-fg md:text-[40px]">
          <span className="block">From first key to enforced ban</span>
          <span className="block text-muted">in five steps.</span>
        </h2>
      </Reveal>

      <Reveal delay={80}>
        <ol className="relative mt-14">
          {/* vertical line */}
          <span
            aria-hidden="true"
            className="absolute bottom-8 left-[7px] top-8 w-px bg-line-strong md:left-[7px]"
          />
          {steps.map((s) => (
            <li
              key={s.number}
              tabIndex={0}
              className="group relative border-t border-line py-8 outline-none first:border-t-0 md:py-10"
            >
              <div className="step-grid grid gap-6 md:grid-cols-[180px_minmax(0,1fr)_minmax(0,1.1fr)] md:gap-x-10">
                <div className="flex items-center gap-4 md:items-start md:pt-1">
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-9 h-2 w-2 rounded-full bg-line-strong transition-colors duration-150 group-hover:bg-accent group-focus-within:bg-accent md:top-10"
                  />
                  <span className="pl-6 font-mono text-xs text-muted md:pl-0">
                    {s.number}
                  </span>
                </div>
                <div className="min-w-0 pl-6 md:pl-0">
                  <h3 className="text-[17px] font-medium text-fg transition-colors duration-150 group-hover:text-accent group-focus-within:text-accent">
                    {s.title}
                  </h3>
                  <p className="mt-2 max-w-[420px] text-[15px] leading-[1.6] text-muted">
                    {s.description}
                  </p>
                </div>
                <div className="step-panel pl-6 md:pl-0">
                  <div className="rounded-lg border border-line bg-panel p-4">
                    <p className="font-mono text-[11px] text-muted">
                      {s.panelLabel}
                    </p>
                    <div className="mt-2 space-y-1 break-words font-mono text-xs leading-relaxed text-fg">
                      {s.panelLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}
