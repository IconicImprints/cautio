import Link from "next/link";
import { HeroVisual } from "./HeroVisual";

export function Hero() {
  return (
    <section className="mx-auto max-w-[1080px] px-6 pt-24 md:px-10 md:pt-36">
      {/* No scroll-reveal here: this is the LCP region, keep it painted immediately */}
      <div>
        <p className="text-[13px] text-muted">
          Security monitoring for developers
        </p>
        <h1 className="mt-4 text-[38px] font-medium leading-[1.05] tracking-[-0.03em] text-fg md:text-[60px]">
          <span className="block">See who&apos;s attacking your login.</span>
          <span className="block text-muted">
            Ban them from one place.
          </span>
        </h1>
        <p className="mt-6 max-w-[560px] text-[15px] leading-[1.6] text-muted md:text-base">
          Cautio collects the auth and security events your server sends, flags
          repeated failed logins, and lets you ban users. Your app checks one
          endpoint to enforce it.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/signup"
            className="rounded-full bg-fg px-5 py-2.5 text-sm font-medium text-base transition-colors duration-150 hover:bg-white"
          >
            Start free
          </Link>
          <a
            href="#how-it-works"
            className="rounded-full border border-line-strong px-5 py-2.5 text-sm text-fg transition-colors duration-150 hover:border-fg/50"
          >
            How it works
          </a>
        </div>
        <p className="mt-4 text-[13px] text-muted">Free. No credit card.</p>
      </div>
      <div className="mt-16">
        <HeroVisual />
      </div>
    </section>
  );
}
