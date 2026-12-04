import Link from "next/link";
import type { ComponentProps, ComponentPropsWithRef } from "react";

export type ButtonVariant = "primary" | "forest" | "secondary" | "ghost" | "on-dark";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

type ButtonStyle = {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

function buttonClassName(variant: ButtonVariant, size: ButtonSize, className?: string) {
  return ["campus-button", `campus-button--${variant}`, `campus-button--${size}`, className]
    .filter(Boolean)
    .join(" ");
}

export type ButtonProps = ComponentPropsWithRef<"button"> & ButtonStyle;
export type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyle;

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return <button {...props} type={type} className={buttonClassName(variant, size, className)} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonLinkProps) {
  return <Link {...props} className={buttonClassName(variant, size, className)} />;
}
