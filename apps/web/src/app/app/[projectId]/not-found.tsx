import Link from "next/link";

export default function ProjectNotFound() {
  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center"
    >
      <h1 className="text-lg font-medium text-fg">Project not found</h1>
      <p className="mt-3 max-w-sm text-sm leading-[1.6] text-muted">
        This project doesn&rsquo;t exist or you don&rsquo;t have access to
        it.
      </p>
      <Link
        href="/app"
        className="mt-6 inline-block rounded-full border border-line-strong px-4 py-2 text-sm text-fg transition-colors duration-150 hover:border-fg/50"
      >
        Back to projects
      </Link>
    </main>
  );
}
