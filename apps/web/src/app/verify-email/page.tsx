import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { VerifyEmailPanel } from "@/components/auth/VerifyEmailPanel";
import { getPendingEmail, maskEmail } from "@/lib/auth/pending-email";

export const instant = false;

export const metadata: Metadata = {
  title: "Verify your email",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage() {
  const pending = await getPendingEmail();
  const masked = pending ? maskEmail(pending) : null;

  return (
    <AuthShell
      title="Check your inbox"
      subtitle={
        masked
          ? `We sent a verification link to ${masked}.`
          : "If you just signed up, check your inbox for a verification link."
      }
    >
      {masked ? (
        <VerifyEmailPanel />
      ) : (
        <p className="text-center text-sm">
          <Link
            href="/signup"
            className="text-muted underline-offset-4 hover:text-fg hover:underline"
          >
            Back to sign up
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
