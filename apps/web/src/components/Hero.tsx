import Link from "next/link";
import { whitePill, secondaryPill } from "./ui";

export function Hero() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-[1320px] px-6 pb-16 pt-14 md:px-10 md:pb-24 md:pt-20">
        <p className="text-[13px] text-muted">Cautio</p>
        <h1 className="mt-4 text-[clamp(30px,3.4vw,36px)] font-normal leading-[1.2] tracking-[-0.02em]">
          <span className="block text-fg">
            See who&apos;s attacking your login.
          </span>
          <span className="block text-muted">
            Ban them from one place.
          </span>
        </h1>
        <p className="mt-5 max-w-[560px] text-base leading-[1.5] text-muted">
          Cautio collects the auth and security events your server sends, flags
          repeated failed logins, and lets you ban users. Your app checks one
          endpoint to enforce it.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/signup" className={whitePill}>
            Start free
          </Link>
          <a href="#how-it-works" className={secondaryPill}>
            How it works
          </a>
        </div>
        <p className="mt-4 text-[13px] text-muted">Free. No credit card.</p>
      </div>
    </section>
  );
}
