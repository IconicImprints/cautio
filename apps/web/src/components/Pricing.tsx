import Link from "next/link";
import { Reveal } from "./Reveal";

const includes = [
  "Projects and API keys",
  "Event ingestion and history",
  "Users and moderation",
  "Failed-login alerts",
  "Audit log",
];

export function Pricing() {
  return (
    <section
      id="pricing"
      className="mx-auto max-w-[1080px] scroll-mt-20 px-6 py-24 md:px-10 md:py-[120px]"
    >
      <Reveal>
        <p className="text-[13px] text-muted">Pricing</p>
        <h2 className="mt-4 max-w-[640px] text-[32px] font-medium leading-[1.1] tracking-[-0.03em] text-fg md:text-[40px]">
          <span className="block">Free.</span>
          <span className="block text-muted">
            No card, no trial, no tiers.
          </span>
        </h2>
      </Reveal>

      <Reveal delay={80}>
        <div className="mt-12 max-w-[420px] rounded-xl border border-line bg-panel p-7">
          <p className="text-4xl font-medium tracking-tight text-fg">
            $0<span className="text-base font-normal text-muted">/month</span>
          </p>
          <Link
            href="/signup"
            className="mt-6 inline-block rounded-full bg-fg px-5 py-2.5 text-sm font-medium text-base transition-colors duration-150 hover:bg-white"
          >
            Start free
          </Link>
          <div className="my-6 border-t border-line" />
          <p className="text-[13px] font-medium text-muted">Includes</p>
          <ul className="mt-4 flex flex-col gap-2.5">
            {includes.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-fg">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-accent"
                >
                  <path
                    d="M2.5 7.5l3 3 6-7"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-5 max-w-[420px] text-[13px] leading-[1.6] text-muted">
          Fair-use limits protect the service. Rate limits and event retention
          will be listed in the docs at launch.
        </p>
      </Reveal>
    </section>
  );
}
