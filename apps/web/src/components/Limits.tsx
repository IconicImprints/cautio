import { SectionHead, CheckIcon, DashIcon } from "./ui";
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

function Card({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "does" | "doesnt";
}) {
  return (
    <div className="rounded-lg border border-line bg-panel p-6 md:p-8">
      <h3 className="text-base text-fg">{title}</h3>
      <ul className="mt-5 flex flex-col gap-3">
        {items.map((item) => (
          <li
            key={item}
            className="flex items-start gap-3 text-[15px] leading-[1.5] text-muted"
          >
            {tone === "does" ? (
              <CheckIcon className="mt-0.5 shrink-0 text-accent" />
            ) : (
              <DashIcon className="mt-0.5 shrink-0 text-muted" />
            )}
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Limits() {
  return (
    <section id="limits" className="border-b border-line scroll-mt-16">
      <div className="mx-auto max-w-[1320px] px-6 py-16 md:px-10 md:py-24">
        <Reveal>
          <SectionHead
            eyebrow="Limits"
            line1="What Cautio does."
            line2="And what it doesn't."
          />
        </Reveal>
        <div className="mt-12 gap-3 md:grid md:grid-cols-2">
          <Reveal>
            <Card title="Does" items={doesItems} tone="does" />
          </Reveal>
          <Reveal delay={60}>
            <Card title="Doesn't" items={doesntItems} tone="doesnt" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
