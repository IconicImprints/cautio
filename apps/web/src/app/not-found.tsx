import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <p className="font-mono text-[13px] text-muted">404</p>
      <h1 className="text-2xl font-normal tracking-[-0.02em] text-fg">
        Page not found
      </h1>
      <p className="max-w-sm text-sm text-muted">
        The page you are looking for does not exist or may have moved.
      </p>
      <Link
        href="/"
        className="mt-2 flex h-[43px] items-center rounded-full bg-paper px-[22px] text-base text-ink transition-colors duration-150 hover:bg-white"
      >
        Back to Cautio
      </Link>
    </main>
  );
}
