import Link from "next/link";
import { SectionHead, whitePill } from "./ui";
import { Reveal } from "./Reveal";

const dashEvents = [
  { type: "auth.login_failed", user: "user_8f3a", sev: "crit", time: "2s" },
  { type: "auth.login_success", user: "user_11c2", sev: "ok", time: "9s" },
  { type: "security.rate_limited", user: "user_77b0", sev: "warn", time: "14s" },
  { type: "auth.signup", user: "user_3d9e", sev: "ok", time: "31s" },
  { type: "security.suspicious", user: "user_8f3a", sev: "warn", time: "48s" },
  { type: "auth.login_failed", user: "user_8f3a", sev: "crit", time: "1m" },
] as const;

const sevDot: Record<string, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  crit: "bg-crit",
};

export function ProductWindow() {
  return (
    <section id="product" className="border-b border-line scroll-mt-16">
      <div className="mx-auto max-w-[1320px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHead
              eyebrow="Product"
              line1="See every login attempt."
              line2="Act on the ones that matter."
            />
            <Link href="/signup" className={whitePill}>
              Start free
            </Link>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div
            aria-hidden="true"
            className="mt-12 overflow-hidden rounded-[10px] border border-line bg-panel"
          >
            {/* title bar */}
            <div className="relative flex items-center gap-1.5 border-b border-line px-4 py-2.5">
              <span className="h-2 w-2 rounded-full bg-line-strong" />
              <span className="h-2 w-2 rounded-full bg-line-strong" />
              <span className="h-2 w-2 rounded-full bg-line-strong" />
              <span className="absolute left-1/2 -translate-x-1/2 text-[13px] text-muted">
                Cautio Dashboard
              </span>
              <span className="ml-auto text-[11px] text-muted">example data</span>
            </div>

            <div className="md:grid md:grid-cols-[220px_minmax(0,1fr)_240px]">
              {/* sidebar */}
              <div className="hidden border-r border-line bg-base p-3 md:block">
                <p className="px-2 pb-2 pt-1 text-[11px] text-muted">OPEN ALERTS 1</p>
                <ul className="flex flex-col gap-0.5">
                  {["Overview", "Events", "Users", "Alerts", "Audit log"].map(
                    (item, i) => (
                      <li
                        key={item}
                        className={`rounded-md px-2 py-1.5 text-[13px] ${
                          i === 1 ? "bg-raised text-fg" : "text-muted"
                        }`}
                      >
                        {item}
                      </li>
                    ),
                  )}
                </ul>
              </div>

              {/* events list */}
              <div className="min-w-0 border-b border-line p-3 md:border-b-0 md:border-r">
                <ul>
                  {dashEvents.map((e, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-3 rounded-md px-2 py-2"
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${sevDot[e.sev]}`} />
                      <span className="shrink-0 font-mono text-[13px] text-fg">
                        {e.type}
                      </span>
                      <span className="hidden shrink-0 font-mono text-[13px] text-muted sm:inline">
                        {e.user}
                      </span>
                      <span className="ml-auto shrink-0 font-mono text-[13px] text-muted">
                        {e.time}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* user detail */}
              <div className="hidden min-w-0 p-4 md:block">
                <p className="font-mono text-[13px] text-fg">user_8f3a</p>
                <p className="mt-1 font-mono text-[12px] text-muted">
                  attacker@example.com
                </p>
                <div className="mt-4 space-y-1.5 text-[13px]">
                  <p className="flex justify-between text-muted">
                    Status <span className="text-ok">Active</span>
                  </p>
                  <p className="flex justify-between text-muted">
                    Failed logins <span className="text-fg">5</span>
                  </p>
                </div>
                <div className="mt-5 inline-flex items-center rounded-full bg-paper px-3.5 py-1.5 text-[13px] text-ink">
                  Ban user
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-[13px] text-muted">
            Illustration with example data
          </p>
        </Reveal>
      </div>
    </section>
  );
}
