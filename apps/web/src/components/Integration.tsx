import { CommandTabs } from "./CommandTabs";
import { FitBox } from "./FitBox";
import { Reveal } from "./Reveal";

const mediaEvents = [
  { type: "auth.login_failed", user: "user_8f3a", ip: "203.0.113.7", time: "2s ago", sev: "crit" },
  { type: "auth.login_success", user: "user_11c2", ip: "198.51.100.4", time: "9s ago", sev: "ok" },
  { type: "security.rate_limited", user: "user_77b0", ip: "192.0.2.18", time: "14s ago", sev: "warn" },
  { type: "auth.signup", user: "user_3d9e", ip: "203.0.113.41", time: "31s ago", sev: "ok" },
  { type: "security.suspicious", user: "user_8f3a", ip: "203.0.113.7", time: "48s ago", sev: "warn" },
  { type: "auth.login_failed", user: "user_8f3a", ip: "203.0.113.7", time: "1m ago", sev: "crit" },
] as const;

const sevDot: Record<string, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  crit: "bg-crit",
};

function MediaWindow() {
  return (
    <div
      data-media-window
      aria-hidden="true"
      className="w-[min(560px,100%)] overflow-hidden rounded-[10px] border border-line bg-panel"
    >
      <div className="relative flex items-center gap-1.5 border-b border-line px-4 py-2.5">
        <span className="h-2 w-2 rounded-full bg-line-strong" />
        <span className="h-2 w-2 rounded-full bg-line-strong" />
        <span className="h-2 w-2 rounded-full bg-line-strong" />
        <span className="absolute left-1/2 -translate-x-1/2 text-[13px] text-muted">
          events
        </span>
        <span className="ml-auto text-[11px] text-muted">example data</span>
      </div>
      <div className="p-2">
        <ul>
          {mediaEvents.map((e, i) => (
            <li
              key={i}
              className="media-row flex items-center gap-3 rounded-md px-3 py-2"
              style={{ animationDelay: `${i * 1.3}s` }}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${sevDot[e.sev]}`} />
              <span className="shrink-0 font-mono text-[13px] text-fg">
                {e.type}
              </span>
              <span className="hidden shrink-0 font-mono text-[13px] text-muted sm:inline">
                {e.user}
              </span>
              <span className="hidden shrink-0 font-mono text-[13px] text-muted md:inline">
                {e.ip}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[13px] text-muted">
                {e.time}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center gap-3 rounded-md border border-line px-3 py-2.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-crit" />
          <span className="font-mono text-[13px] text-fg">
            5 failed logins in 10 min
          </span>
          <span className="ml-auto font-mono text-[13px] text-warn">
            Alert raised
          </span>
        </div>
      </div>
    </div>
  );
}

export function Integration() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-[1320px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <div className="border border-line lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            {/* left: copy + tabs */}
            <div className="flex min-w-0 flex-col justify-center p-6 lg:p-10">
              <h2 className="text-[20px] font-normal leading-[1.3] tracking-[-0.02em]">
                <span className="block text-fg">One endpoint, any stack.</span>
                <span className="block text-muted">Add it to your server.</span>
              </h2>
              <div className="mt-6">
                <CommandTabs />
              </div>
            </div>

            {/* right: media panel */}
            <div
              data-media-panel
              className="relative flex min-h-0 flex-col overflow-hidden border-t border-line bg-[linear-gradient(160deg,#C9CEC8,#B7BDB4)] lg:border-l lg:border-t-0"
            >
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06]"
                aria-hidden="true"
              >
                <filter id="cautio-noise">
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.9"
                    numOctaves="2"
                    stitchTiles="stitch"
                  />
                  <feColorMatrix type="saturate" values="0" />
                </filter>
                <rect width="100%" height="100%" filter="url(#cautio-noise)" />
              </svg>
              <div className="relative flex min-h-0 flex-1 items-center justify-center p-6 lg:p-8">
                <div className="w-full max-w-[560px]">
                  <div className="hidden lg:block">
                    <MediaWindow />
                  </div>
                  <FitBox className="h-[228px] w-full lg:hidden">
                    <MediaWindow />
                  </FitBox>
                </div>
              </div>
              <p className="relative px-5 pb-4 text-center text-[13px] text-[#3c3f3a]">
                Illustration with example data
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
