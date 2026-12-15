import type { Metadata } from "next";
import { AccountManager } from "./AccountManager";
import { requireUser } from "@/lib/auth/session";

export const instant = false;

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Account</h1>
      <p className="mt-1 text-sm text-muted">{user.email}</p>
      <div className="mt-6">
        <AccountManager email={user.email ?? ""} />
      </div>
    </div>
  );
}
