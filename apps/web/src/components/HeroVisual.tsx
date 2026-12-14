const events = [
  { type: "auth.login_failed", user: "user_123", time: "2m", sev: "crit" },
  { type: "security.rate_limited", user: "user_482", time: "4m", sev: "warn" },
  { type: "auth.login_success", user: "user_011", time: "6m", sev: "info" },
  { type: "auth.signup", user: "user_902", time: "9m", sev: "info" },
  { type: "security.suspicious", user: "user_337", time: "12m", sev: "warn" },
  { type: "auth.login_failed", user: "user_123", time: "14m", sev: "crit" },
  { type: "auth.login_success", user: "user_555", time: "18m", sev: "info" },
] as const;

const sevColor: Record<string, string> = {
  info: "bg-muted",
  warn: "bg-warn",
  crit: "bg-crit",
};

export function HeroVisual() {
  return (
    <figure className="mt-16">
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-xl border border-line bg-panel"
      >
        {/* window bar */}
        <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          <span className="ml-3 font-mono text-xs text-muted">
            cautio — activity
          </span>
        </div>

        <div className="grid md:grid-cols-[1.4fr_1fr]">
          {/* events pane */}
          <div className="border-b border-line md:border-b-0 md:border-r">
            <div className="border-b border-line px-4 py-2.5 font-mono text-[11px] tracking-wide text-muted">
              RECENT EVENTS
            </div>
            <ul>
              {events.map((e, i) => (
                <li
                  key={i}
                  className="hero-row flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0"
                  style={{ animationDelay: `${i * 1.4}s` }}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${sevColor[e.sev]}`}
                  />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">
                    {e.type}
                  </span>
                  <span className="hidden shrink-0 font-mono text-xs text-muted sm:inline">
                    {e.user}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted">
                    {e.time}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* alert pane */}
          <div className="flex flex-col justify-center p-4">
            <div className="rounded-lg border border-line bg-raised p-4">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-crit" />
                <span className="font-mono text-[11px] text-warn">
                  ALERT
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-fg">
                5 failed logins in 10 min
              </p>
              <p className="mt-1 font-mono text-xs text-muted">
                user_123 · 203.0.113.7
              </p>
              <div className="mt-3 flex gap-2">
                <span className="rounded-full bg-fg px-3 py-1 text-xs font-medium text-base">
                  Ban user
                </span>
                <span className="rounded-full border border-line-strong px-3 py-1 text-xs text-muted">
                  Temp ban
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-[13px] text-muted">
        Illustration with example data
      </figcaption>
    </figure>
  );
}
