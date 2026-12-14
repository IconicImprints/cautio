import Link from "next/link";
import { Reveal } from "./Reveal";

export function ClosingCta() {
  return (
    <section className="mx-auto max-w-[1080px] px-6 py-32 md:px-10 md:py-44">
      <Reveal>
        <h2 className="max-w-[720px] text-[36px] font-medium leading-[1.05] tracking-[-0.03em] text-fg md:text-[56px]">
          Try Cautio now.
        </h2>
        <Link
          href="/signup"
          className="mt-10 inline-block rounded-full bg-fg px-6 py-3 text-sm font-medium text-base transition-colors duration-150 hover:bg-white"
        >
          Start free
        </Link>
      </Reveal>
    </section>
  );
}
