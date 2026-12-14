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
      <h3 className="text-[15px] text-muted">{title}</h3>
      <ul className="mt-4 flex flex-col gap-3">
        {links.map((l) => (
          <li key={l.label}>
            <Link
              href={l.href}
              className="text-[15px] text-fg transition-colors duration-150 hover:text-muted"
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
    <footer className="bg-footer">
      <div className="mx-auto max-w-[1320px] px-6 py-20 md:px-10">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-3 lg:grid-cols-5">
          <div>
            <Logo />
          </div>
          <Column title="Product" links={footerLinks.product} />
          <Column title="Project" links={footerLinks.project} />
          <Column title="Account" links={footerLinks.account} />
          <Column title="Community" links={footerLinks.social} />
        </div>
        <div className="mt-16 flex flex-col gap-2 border-t border-line pt-6 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Cautio</p>
          <p>Open source under the MIT License</p>
        </div>
      </div>
    </footer>
  );
}
