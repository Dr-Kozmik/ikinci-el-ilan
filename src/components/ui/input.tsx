"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";

export type InputProps = ComponentPropsWithRef<"input"> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  wrapperClassName?: string;
};

export function Input({
  id,
  label,
  hint,
  error,
  className,
  wrapperClassName,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const descriptions = [describedBy, hint && hintId, error && errorId].filter(Boolean).join(" ");

  return (
    <div className={["campus-field", wrapperClassName].filter(Boolean).join(" ")}>
      {label && <label htmlFor={inputId} className="campus-field__label">{label}</label>}
      <input
        {...props}
        id={inputId}
        className={["campus-input", className].filter(Boolean).join(" ")}
        aria-describedby={descriptions || undefined}
        aria-invalid={error ? true : invalid}
      />
      {hint && <div id={hintId} className="campus-field__hint">{hint}</div>}
      {error && <div id={errorId} className="campus-field__error">{error}</div>}
    </div>
  );
}
