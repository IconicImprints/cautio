import { features } from "@/content/features";
import { SectionHead, LearnMore } from "./ui";
import { Reveal } from "./Reveal";

function Mini({ art }: { art: string }) {
  const mono = "font-mono text-[12px] leading-relaxed";
  switch (art) {
    case "events":
      return (
        <div className="w-full max-w-[300px] space-y-1.5 px-6 text-center">
          {["auth.login_failed", "auth.login_success", "auth.signup", "security.suspicious"].map(
            (t, i) => (
              <p key={t} className={`${mono} ${i === 3 ? "text-warn" : "text-muted"}`}>
                {t}
              </p>
            ),
          )}
          <p className={`${mono} pt-2 text-ok`}>accepted</p>
        </div>
      );
    case "users":
      return (
        <div className="w-full max-w-[300px] space-y-2 px-6">
          {[
            { u: "ada@example.com", banned: false },
            { u: "grace@example.com", banned: true },
            { u: "linus@example.com", banned: false },
          ].map((r) => (
            <div
              key={r.u}
              className="flex items-center justify-between rounded-md border border-line px-3 py-2"
            >
              <span className="font-mono text-[12px] text-fg">{r.u}</span>
              {r.banned ? (
                <span className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] text-muted">
                  Banned
                </span>
              ) : (
                <span className="text-[11px] text-ok">Active</span>
              )}
            </div>
          ))}
        </div>
      );
    case "alerts":
      return (
        <div className="px-6 text-center">
          <div className="inline-flex items-center gap-3 rounded-md border border-line px-4 py-3">
            <span className="h-2 w-2 rounded-full bg-crit" />
            <span className="font-mono text-[13px] text-fg">
              5 failed logins in 10 min
            </span>
          </div>
          <p className={`${mono} mt-4 text-warn`}>Alert raised</p>
        </div>
      );
    case "keys":
      return (
        <div className="px-6 text-center">
          <p className={`${mono} text-fg`}>ct_sec_••••••••a41f</p>
          <p className={`${mono} mt-3 text-muted`}>shown once</p>
        </div>
      );
    case "audit":
      return (
        <div className="w-full max-w-[300px] space-y-2 px-6">
          {[
            "12:04:11  key rotated",
            "12:02:47  user_8f3a banned",
            "11:58:03  login_failed event",
          ].map((l) => (
            <p key={l} className={`${mono} text-muted`}>
              {l}
            </p>
          ))}
        </div>
      );
    case "enforcement":
      return (
        <div className="w-full max-w-[320px] space-y-2 px-6 text-center">
          <p className={`${mono} text-muted`}>your app asks Cautio:</p>
          <p className={`${mono} text-fg`}>GET /v1/users/user_8f3a/status</p>
          <p className={`${mono} text-ok`}>{'→ {"banned": true}'}</p>
          <p className={`${mono} text-warn`}>{"→ deny()"}</p>
        </div>
      );
    default:
      return null;
  }
}

function Card({ f, i }: { f: (typeof features)[number]; i: number }) {
  return (
    <Reveal delay={(i % 3) * 60} className="h-full">
      <article className="flex h-full flex-col rounded-lg border border-line bg-panel p-6 transition-colors duration-150 hover:border-line-strong">
        <h3 className="text-base text-fg">{f.title}</h3>
        <p className="mt-2 text-base leading-[1.5] text-muted">
          {f.description}
        </p>
        <div className="mt-4">
          <LearnMore href={f.href} />
        </div>
        <div
          className={`mt-6 flex flex-1 items-center justify-center rounded-md ${
            f.tint ? "bg-tint" : "bg-raised"
          } ${f.tall ? "min-h-[380px]" : "min-h-[260px]"}`}
        >
          <Mini art={f.art} />
        </div>
      </article>
    </Reveal>
  );
}

export function Features() {
  const row1 = features.filter((f) => f.tall);
  const row2 = features.filter((f) => !f.tall);
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-[1320px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <SectionHead
            eyebrow="Features"
            line1="Built for the login path."
            line2="Events, bans and alerts. Nothing else."
          />
        </Reveal>
        <div className="mt-12 gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {row1.map((f, i) => (
            <Card key={f.title} f={f} i={i} />
          ))}
        </div>
        <div className="mt-3 gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {row2.map((f, i) => (
            <Card key={f.title} f={f} i={i + 3} />
          ))}
        </div>
      </div>
    </section>
  );
}
