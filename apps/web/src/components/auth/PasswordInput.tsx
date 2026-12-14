"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Field } from "@/components/ui/inputs";

const controlBase =
  "w-full rounded-md border border-line bg-base px-3 text-sm text-fg placeholder:text-dim transition-colors duration-150 hover:border-line-strong focus-visible:border-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-crit";

/** Password input with a show/hide toggle (aria-pressed). */
export function PasswordInput({
  id,
  label,
  hint,
  error,
  className = "",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
}) {
  const [show, setShow] = useState(false);
  const describedBy = [
    hint && !error ? `${id}-hint` : null,
    error ? `${id}-error` : null,
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <Field label={label ?? ""} htmlFor={id} hint={hint} error={error}>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${controlBase} h-9 pr-16 ${className}`}
          {...rest}
        />
        <button
          type="button"
          aria-pressed={show}
          aria-label={show ? "Hide password" : "Show password"}
          onClick={() => setShow((s) => !s)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-[12px] text-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </Field>
  );
}
