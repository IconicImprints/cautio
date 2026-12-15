import type { ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export default async function ProjectLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name")
    .eq("id", projectId)
    .maybeSingle();

  // When the project is missing or foreign, render children without the
  // shell: each page re-checks and calls notFound(), which resolves to the
  // segment not-found boundary ("Project not found"). A notFound() thrown
  // here would bubble to the ROOT boundary instead.
  if (!project) return <>{children}</>;

  const base = `/app/${project.id}`;

  return (
    <AppShell
      navItems={[
        { label: "Overview", href: base },
        { label: "Events", href: `${base}/events` },
        { label: "Users", href: `${base}/users` },
        { label: "Detection rules", href: `${base}/rules` },
        { label: "Alerts", href: `${base}/alerts` },
        { label: "API keys", href: `${base}/keys` },
        { label: "Notifications", href: `${base}/notifications` },
        { label: "Audit log", href: `${base}/audit` },
        { label: "Settings", href: `${base}/settings` },
      ]}
      projectSwitcher={
        <p className="truncate px-1 text-sm font-medium text-fg">
          {project.name}
        </p>
      }
      accountMenu={
        <div className="flex items-center gap-3">
          <Link
            href="/account"
            className="hidden text-[13px] text-muted underline-offset-2 hover:text-fg hover:underline sm:inline"
          >
            Account
          </Link>
          <span className="hidden max-w-40 truncate text-[13px] text-dim sm:inline">
            {user.email}
          </span>
          <SignOutButton />
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
