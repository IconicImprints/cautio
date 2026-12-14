import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { ConfirmForm } from "@/components/auth/ConfirmForm";

export const instant = false;

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false, follow: false },
};

const ALLOWED_TYPES = new Set(["signup", "recovery"]);

export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const tokenHash = typeof sp.token_hash === "string" ? sp.token_hash : "";
  const type = typeof sp.type === "string" ? sp.type : "";
  const next = typeof sp.next === "string" ? sp.next : "";
  const valid = tokenHash.length > 0 && ALLOWED_TYPES.has(type);

  return (
    <AuthShell
      title="Confirm your email"
      subtitle="One more step to finish securing your account."
    >
      {valid ? (
        <ConfirmForm tokenHash={tokenHash} type={type} next={next} />
      ) : (
        <div className="flex flex-col gap-4 text-center">
          <p className="text-sm text-muted">
            This link is invalid or has expired.
          </p>
          <p className="text-sm">
            <Link
              href="/auth/error"
              className="text-muted underline-offset-4 hover:text-fg hover:underline"
            >
              Request a new link
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
