import Link from "next/link";
import { SectionHead, whitePill, CheckIcon } from "./ui";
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
    <section id="pricing" className="border-b border-line scroll-mt-16">
      <div className="mx-auto max-w-[1320px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <SectionHead
            eyebrow="Pricing"
            line1="Free."
            line2="No card, no trial, no tiers."
          />
        </Reveal>
        <Reveal delay={60}>
          <div className="mt-12 w-full max-w-[320px] rounded-xl border border-line bg-panel p-6">
            <p className="text-[13px] text-muted">Free</p>
            <p className="mt-3 text-[40px] leading-none text-fg">
              $0<span className="text-[15px] text-muted">/month</span>
            </p>
            <Link href="/signup" className={`${whitePill} mt-6 w-full`}>
              Start free
            </Link>
            <div className="my-6 border-t border-line" />
            <p className="text-[13px] text-muted">Includes</p>
            <ul className="mt-4 flex flex-col gap-2.5">
              {includes.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[15px] text-fg">
                  <CheckIcon className="mt-0.5 shrink-0 text-accent" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-5 max-w-[320px] text-[13px] leading-[1.6] text-muted">
            Fair-use limits protect the service. Rate limits and event
            retention will be listed in the docs at launch.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
