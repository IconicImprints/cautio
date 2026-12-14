import { features } from "@/content/features";
import { Reveal } from "./Reveal";

function FeatureArt({ kind }: { kind: string }) {
  const common = {
    viewBox: "0 0 96 56",
    fill: "none",
    "aria-hidden": true as const,
    className: "h-14 w-full",
  };
  const stroke = {
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const accent = { stroke: "#6EE7B7", strokeWidth: 1.5, strokeLinecap: "round" as const };

  switch (kind) {
    case "events":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          {[12, 24, 36].map((y) => (
            <g key={y}>
              <rect x="8" y={y - 5} width="80" height="10" rx="2" {...stroke} opacity="0.5" />
              <line x1="14" y1={y} x2="34" y2={y} {...accent} />
              <line x1="70" y1={y} x2="82" y2={y} {...stroke} opacity="0.5" />
            </g>
          ))}
        </svg>
      );
    case "users":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          <circle cx="30" cy="20" r="7" {...stroke} />
          <circle cx="66" cy="20" r="7" {...stroke} />
          <path d="M14 46c0-8 7-13 16-13s16 5 16 13" {...stroke} />
          <path d="M50 46c0-8 7-13 16-13s16 5 16 13" {...stroke} opacity="0.5" />
          <line x1="30" y1="27" x2="30" y2="33" {...accent} />
          <line x1="66" y1="27" x2="66" y2="33" {...accent} opacity="0.5" />
        </svg>
      );
    case "bans":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          <circle cx="48" cy="28" r="18" {...stroke} />
          <circle cx="48" cy="28" r="11" {...stroke} opacity="0.5" />
          <line x1="60" y1="40" x2="74" y2="54" {...accent} strokeWidth="2" />
        </svg>
      );
    case "alerts":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          <path d="M30 14l36 0-6 10v12l-8 6v8h-20v-8l-8-6V24z" {...stroke} />
          <line x1="42" y1="52" x2="54" y2="52" {...accent} strokeWidth="2" />
          <circle cx="66" cy="18" r="3" fill="#E8B24A" />
        </svg>
      );
    case "keys":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          <circle cx="26" cy="28" r="9" {...stroke} />
          <line x1="33" y1="35" x2="52" y2="54" {...stroke} />
          <line x1="46" y1="48" x2="56" y2="38" {...stroke} opacity="0.6" />
          <line x1="40" y1="42" x2="48" y2="34" {...stroke} opacity="0.6" />
          <circle cx="70" cy="16" r="2.5" fill="#6EE7B7" />
        </svg>
      );
    case "audit":
      return (
        <svg {...common} className="h-14 w-full text-muted">
          {[10, 22, 34].map((y) => (
            <g key={y}>
              <circle cx="16" cy={y + 4} r="3" {...stroke} />
              <line x1="26" y1={y + 4} x2="62" y2={y + 4} {...stroke} opacity="0.5" />
              <path
                d={`M70 ${y + 1}l3 3 5-6`}
                {...accent}
              />
            </g>
          ))}
        </svg>
      );
    default:
      return null;
  }
}

export function Features() {
  return (
    <section
      id="features"
      className="mx-auto max-w-[1080px] scroll-mt-20 px-6 py-24 md:px-10 md:py-[120px]"
    >
      <Reveal>
        <p className="text-[13px] text-muted">What you get</p>
        <h2 className="mt-4 max-w-[640px] text-[32px] font-medium leading-[1.1] tracking-[-0.03em] text-fg md:text-[40px]">
          <span className="block">
            Everything you need to watch a login.
          </span>
          <span className="block text-muted">Nothing you don&apos;t.</span>
        </h2>
      </Reveal>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f, i) => (
          <Reveal key={f.title} delay={(i % 3) * 60}>
            <article className="flex h-full flex-col rounded-xl border border-line bg-panel p-5 transition-shadow duration-150 hover:shadow-[0_0_0_1px_var(--color-line-strong)]">
              <div className="rounded-lg border border-line bg-base p-3">
                <FeatureArt kind={f.art} />
              </div>
              <h3 className="mt-4 text-[15px] font-medium text-fg">{f.title}</h3>
              <p className="mt-2 text-sm leading-[1.6] text-muted">
                {f.description}
              </p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
