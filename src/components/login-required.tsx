import { Lock } from "lucide-react";
import { loginHref, signupHref } from "./guest-cta";
import { ButtonLink, EmptyState, PageContainer } from "./ui";

export type LoginRequiredProps = {
  /** Page-specific heading, e.g. "Mesajlarını görmek için giriş yap". */
  title: string;
  description?: string;
  /** Same-origin app path incl. query the visitor returns to after login (validated by `safeReturnPath`). */
  path: string;
};

export const LOGIN_REQUIRED_DESCRIPTION = "Bu sayfa kampüs e-postanla giriş yapan üyelere açık.";

/** `/giris?next=<path>` for a gated page; same builder as every other guest call to action. */
export function loginRequiredHref(path: string): string {
  return loginHref(path);
}

/**
 * Rendered by member-only pages INSTEAD of their content when nobody is signed in (ADR-012). The navigation stays
 * identical for everyone; the page itself says a login is needed. It carries no member data and calls no member API.
 */
export function LoginRequired({ title, description = LOGIN_REQUIRED_DESCRIPTION, path }: LoginRequiredProps) {
  return (
    <PageContainer className="py-10">
      <div data-testid="login-required">
        <EmptyState
          headingLevel={1}
          icon={<Lock />}
          title={title}
          description={description}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <ButtonLink href={loginRequiredHref(path)} rel="nofollow">Giriş yap</ButtonLink>
              <ButtonLink href={signupHref(path)} variant="secondary" rel="nofollow">Kayıt ol</ButtonLink>
              <ButtonLink href="/kesfet" variant="secondary">Keşfet&apos;e dön</ButtonLink>
            </div>
          }
        />
      </div>
    </PageContainer>
  );
}
