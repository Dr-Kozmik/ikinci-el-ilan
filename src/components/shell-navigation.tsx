"use client";

import { Bell, Compass, Heart, LogIn, MessageCircle, MessagesSquare, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { loginHref } from "./guest-cta";
import { ButtonLink } from "./ui/button";

const explore = { href: "/kesfet", label: "Keşfet", icon: Compass };
const favorites = { href: "/kaydedilenler", label: "Favoriler", icon: Heart };
const forum = { href: "/forum", label: "Forum", icon: MessagesSquare };
const publish = { href: "/ilan/yeni", label: "İlan ver", icon: Plus };
const messages = { href: "/mesajlar", label: "Mesajlar", icon: MessageCircle };
const notifications = { href: "/bildirimler", label: "Bildirimler", icon: Bell };
const profile = { href: "/profil", label: "Profil", icon: UserRound };

// Mobile: Forum takes the bottom-bar slot Favoriler had; favorites (heart) and notifications (bell) live in the
// mobile header (globals.css hides the other header icons below 64rem). Desktop shows every icon in the header.
const headerItems = [favorites, forum, messages, notifications, profile];
const mobileItems = [explore, forum, publish, messages, profile];

// Signed-out visitors (ADR-012) browse: Keşfet and Forum plus a login action; member-only destinations
// (Mesajlar, Bildirimler, Favoriler, Profil, İlan ver) are not offered.
const login = { href: "/giris", label: "Giriş yap", icon: LogIn };
const guestHeaderItems = [explore, forum];
const guestMobileItems = [explore, forum, login];

/** Exposed for tests: which destinations each bar offers, in order. */
export const navigationHrefs = {
  header: headerItems.map((item) => item.href),
  mobile: mobileItems.map((item) => item.href),
  guestHeader: guestHeaderItems.map((item) => item.href),
  guestMobile: guestMobileItems.map((item) => item.href),
};

export function HeaderNavigationLinks({ pathname, guest = false }: { pathname?: string; guest?: boolean }) {
  return (
    <nav aria-label="Hesap ve ilanlar" className="campus-header-nav">
      {(guest ? guestHeaderItems : headerItems).map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-label={label}
          aria-current={pathname === href ? "page" : pathname?.startsWith(`${href}/`) ? "location" : undefined}
          className="campus-header-nav__icon"
        >
          <Icon size={21} aria-hidden="true" />
        </Link>
      ))}
      {guest ? (
        <ButtonLink href={loginHref(pathname ?? "/kesfet")} className="campus-header-nav__publish">
          <LogIn size={20} aria-hidden="true" />
          {login.label}
        </ButtonLink>
      ) : (
        <ButtonLink
          href={publish.href}
          className="campus-header-nav__publish"
          aria-current={pathname === publish.href ? "page" : undefined}
        >
          <Plus size={20} aria-hidden="true" />
          {publish.label}
        </ButtonLink>
      )}
    </nav>
  );
}

export function MobileNavigationLinks({ pathname, guest = false }: { pathname?: string; guest?: boolean }) {
  return (
    <nav aria-label="Ana menü" className="campus-bottom-nav">
      <ul>
        {(guest ? guestMobileItems : mobileItems).map(({ href: itemHref, label, icon: Icon }) => {
          const href = guest && itemHref === login.href ? loginHref(pathname ?? "/kesfet") : itemHref;
          const isExplore = href === explore.href && (
            pathname === "/" ||
            (pathname?.startsWith("/ilan/") && pathname !== publish.href)
          );
          const current = pathname === href ? "page" : isExplore || pathname?.startsWith(`${href}/`) ? "location" : undefined;

          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current}
                className={href === publish.href ? "campus-bottom-nav__publish" : undefined}
              >
                <span className="campus-bottom-nav__icon"><Icon size={21} aria-hidden="true" /></span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function HeaderNavigation({ guest = false }: { guest?: boolean }) {
  return <HeaderNavigationLinks pathname={usePathname()} guest={guest} />;
}

export function MobileNavigation({ guest = false }: { guest?: boolean }) {
  return <MobileNavigationLinks pathname={usePathname()} guest={guest} />;
}
