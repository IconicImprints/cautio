import Link from "next/link";
import { footerLinks } from "@/content/site";
import { Logo } from "./Logo";

function Column({
  title,
  links,
}: {
  title: string;
  links: readonly { label: string; href: string }[];
}) {
  return (
    <div>
      <h3 className="text-[13px] font-medium text-muted">{title}</h3>
      <ul className="mt-3 flex flex-col gap-2">
        {links.map((l) => (
          <li key={l.label}>
            <Link
              href={l.href}
              className="text-sm text-muted transition-colors duration-150 hover:text-fg"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-[1080px] px-6 py-14 md:px-10 md:py-16">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-4 max-w-[220px] text-sm leading-relaxed text-muted">
              Security monitoring and user moderation for developers.
            </p>
          </div>
          <Column title="Product" links={footerLinks.product} />
          <Column title="Project" links={footerLinks.project} />
          <Column title="Account" links={footerLinks.account} />
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-line pt-6 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Cautio</p>
          <p>Open source under the MIT License</p>
        </div>
      </div>
    </footer>
  );
}
