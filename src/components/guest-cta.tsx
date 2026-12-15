import { LogIn } from "lucide-react";
import type { ReactNode } from "react";
import { safeReturnPath } from "@/features/auth/policy";
import { ButtonLink } from "./ui/button";

/** `/giris?next=<path>`; `safeReturnPath` keeps the target a same-origin app path (falls back to /kesfet). */
export function loginHref(next: string): string {
  return `/giris?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/** `/kayit?next=<path>`; same validation as `loginHref`. */
export function signupHref(next: string): string {
  return `/kayit?next=${encodeURIComponent(safeReturnPath(next))}`;
}

/**
 * Replaces every write control (offer, message, favorite, report) for signed-out visitors (ADR-012).
 * Guests can browse; anything that writes needs a verified student account.
 */
export function GuestLoginCta({ next, children, className }: { next: string; children?: ReactNode; className?: string }) {
  return (
    <div
      data-testid="guest-cta"
      className={["rounded-xl bg-[var(--surface)] p-4 flex flex-wrap items-center justify-between gap-3", className]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="font-semibold">{children ?? "Kitaba talip olmak ve mesaj göndermek için giriş yap."}</p>
      <ButtonLink href={loginHref(next)}>
        <LogIn size={18} aria-hidden="true" />
        Giriş yap
      </ButtonLink>
      <ButtonLink href={signupHref(next)} variant="secondary">Kayıt ol</ButtonLink>
    </div>
  );
}
