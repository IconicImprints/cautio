import Link from "next/link";
import { whitePill } from "./ui";
import { Reveal } from "./Reveal";

export function ClosingCta() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto flex max-w-[1320px] flex-col items-center px-6 py-28 text-center md:py-40">
        <Reveal>
          <h2 className="text-[clamp(44px,6vw,72px)] font-normal leading-[1] tracking-[-0.04em] text-fg">
            Try Cautio now.
          </h2>
          <Link href="/signup" className={`${whitePill} mt-10`}>
            Start free
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
