import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign-in will be available at launch.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center justify-center px-6 py-24"
    >
      <Logo />
      <div className="mt-10 w-full max-w-[380px] rounded-xl border border-line bg-panel p-8 text-center">
        <h1 className="text-lg font-medium text-fg">
          Sign-in will be available at launch
        </h1>
        <p className="mt-3 text-sm leading-[1.6] text-muted">
          Account creation is not open yet. Cautio is in early development.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-full border border-line-strong px-4 py-2 text-sm text-fg transition-colors duration-150 hover:border-fg/50"
        >
          Back to Cautio
        </Link>
      </div>
    </main>
  );
}
