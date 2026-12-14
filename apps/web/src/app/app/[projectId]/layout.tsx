import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/auth/schemas";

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
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name")
    .eq("id", projectId)
    .maybeSingle();

  // Not found OR another tenant's project — identical 404.
  if (!project) notFound();

  const base = `/app/${project.id}`;

  return (
    <AppShell
      navItems={[
        { label: "Overview", href: base },
        { label: "Events", href: `${base}/events` },
        { label: "Detection rules", href: `${base}/rules` },
        { label: "Alerts", href: `${base}/alerts` },
        { label: "API keys", href: `${base}/keys` },
      ]}
      projectSwitcher={
        <p className="truncate px-1 text-sm font-medium text-fg">
          {project.name}
        </p>
      }
      accountMenu={
        <div className="flex items-center gap-3">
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
