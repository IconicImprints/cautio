"use client";

import Link from "next/link";
import { ErrorState } from "@/components/ui/States";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-lg">
        <ErrorState
          title="Something went wrong"
          message="An unexpected error occurred. You can try again, or head back home."
          errorId={error.digest}
          onRetry={reset}
          retryLabel="Try again"
        />
        <p className="mt-4 text-center text-sm">
          <Link
            href="/"
            className="text-accent transition-colors duration-150 hover:text-fg"
          >
            Back to Cautio →
          </Link>
        </p>
      </div>
    </main>
  );
}
