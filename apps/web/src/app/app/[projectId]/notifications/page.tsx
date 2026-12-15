import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NotificationsManager } from "./NotificationsManager";
import {
  getMyNotificationPref,
  getProjectSettings,
  listDeliveries,
  listNotificationPrefs,
  listWebhooks,
} from "@/lib/api/notifications";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Notifications",
  robots: { index: false, follow: false },
};

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  const emailEnabled = Boolean(
    process.env.CAUTIO_SMTP_URL && process.env.CAUTIO_EMAIL_FROM,
  );

  const [webhooks, prefs, settings, deliveries, myPrefs] = await Promise.all([
    listWebhooks(project.id),
    listNotificationPrefs(project.id),
    getProjectSettings(project.id),
    listDeliveries(project.id),
    getMyNotificationPref(project.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Notifications</h1>
      <p className="mt-1 text-sm text-muted">
        Webhook endpoints for alerts in this project. Email alerts are
        available once SMTP is configured.
      </p>
      <div className="mt-6">
        <NotificationsManager
          projectId={project.id}
          webhooks={webhooks}
          prefs={prefs}
          settings={settings}
          deliveries={deliveries}
          myPrefs={myPrefs}
          emailEnabled={emailEnabled}
        />
      </div>
    </div>
  );
}
