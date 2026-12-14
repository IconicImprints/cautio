import { Reveal } from "./Reveal";

const doesItems = [
  "Sees the events your server sends",
  "Stores and displays them",
  "Flags repeated failed logins",
  "Records bans and exposes their status",
];

const doesntItems = [
  "Monitor your app without integration code",
  "Read your Supabase logs or hold your Supabase service key",
  "Block users on its own — your app must check the status endpoint",
  "Accept keys from the browser",
];

function List({ title, items, tone }: { title: string; items: string[]; tone: "does" | "doesnt" }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-6 md:p-8">
      <h3
        className={`text-[13px] font-medium ${
          tone === "does" ? "text-accent" : "text-muted"
        }`}
      >
        {title}
      </h3>
      <ul className="mt-5 flex flex-col gap-3">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 text-[15px] leading-[1.6] text-fg">
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden="true"
              className={`mt-1 shrink-0 ${tone === "does" ? "text-accent" : "text-muted"}`}
            >
              {tone === "does" ? (
                <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              )}
            </svg>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Limits() {
  return (
    <section
      id="limits"
      className="mx-auto max-w-[1080px] scroll-mt-20 px-6 py-24 md:px-10 md:py-[120px]"
    >
      <Reveal>
        <p className="text-[13px] text-muted">Honest by design</p>
        <h2 className="mt-4 max-w-[640px] text-[32px] font-medium leading-[1.1] tracking-[-0.03em] text-fg md:text-[40px]">
          <span className="block">What Cautio does.</span>
          <span className="block text-muted">And what it doesn&apos;t.</span>
        </h2>
      </Reveal>
      <div className="mt-12 grid gap-4 md:grid-cols-2">
        <Reveal>
          <List title="Does" items={doesItems} tone="does" />
        </Reveal>
        <Reveal delay={80}>
          <List title="Doesn't" items={doesntItems} tone="doesnt" />
        </Reveal>
      </div>
    </section>
  );
}
