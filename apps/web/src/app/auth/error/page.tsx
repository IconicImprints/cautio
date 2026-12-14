import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";

export const instant = false;

export const metadata: Metadata = {
  title: "Link expired",
  robots: { index: false, follow: false },
};

export default function AuthErrorPage() {
  return (
    <AuthShell
      title="This link is invalid or has expired"
      subtitle="Verification and reset links can only be used once."
    >
      <div className="flex flex-col gap-3 text-center text-sm">
        <Link
          href="/verify-email"
          className="text-fg underline-offset-4 hover:underline"
        >
          Resend a verification email
        </Link>
        <Link
          href="/forgot-password"
          className="text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Request a new reset link
        </Link>
        <Link
          href="/login"
          className="text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    </AuthShell>
  );
}
