import { steps } from "@/content/steps";
import { SectionHead, whitePill } from "./ui";
import { Reveal } from "./Reveal";

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="border-b border-line scroll-mt-16"
    >
      <div className="mx-auto max-w-[720px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <SectionHead
            eyebrow="How it works"
            line1="From first key to enforced ban,"
            line2="in five steps."
          />
          <div className="mt-8">
            <a href="/signup" className={`${whitePill} w-fit`}>
              Start free
            </a>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <ol className="relative mt-14">
            {/* central vertical line (desktop) */}
            <span
              aria-hidden="true"
              className="absolute bottom-10 left-1/2 top-10 hidden w-px -translate-x-1/2 bg-line md:block"
            />
            {steps.map((s, i) => {
              const odd = i % 2 === 0;
              return (
                <li
                  key={s.number}
                  tabIndex={0}
                  className="tl-row relative border-t border-line py-10 first:border-t-0 md:py-14"
                >
                  {/* dot on the central line */}
                  <span
                    aria-hidden="true"
                    className="absolute left-5 top-12 hidden h-2 w-2 rounded-full bg-fg md:left-1/2 md:-translate-x-1/2 md:block"
                  />
                  <div className="md:grid md:grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] md:items-start">
                    {/* text block */}
                    <div
                      className={`min-w-0 ${
                        odd
                          ? "md:col-start-1 md:row-start-1 md:pr-10 md:text-right"
                          : "md:col-start-3 md:row-start-1 md:pl-10"
                      }`}
                    >
                      <p className="font-mono text-[13px] text-fg">{s.number}</p>
                      <h3 className="tl-title mt-2 text-xl text-fg">
                        {s.title}
                      </h3>
                      <p className="tl-sub mt-2 text-xl leading-[1.4] text-muted">
                        {s.description}
                      </p>
                    </div>
                    {/* preview card */}
                    <div
                      className={`tl-preview mt-5 w-[220px] rounded-md border border-line bg-panel p-4 md:row-start-1 md:mt-0 ${
                        odd
                          ? "md:col-start-3 md:pl-10"
                          : "md:col-start-1 md:pr-10 md:justify-self-end"
                      }`}
                    >
                      <p className="font-mono text-[11px] text-muted">
                        {s.panelLabel}
                      </p>
                      <div className="mt-2 space-y-1 break-words font-mono text-xs leading-relaxed text-fg">
                        {s.panelLines.map((line, j) => (
                          <p key={j}>{line}</p>
                        ))}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}
