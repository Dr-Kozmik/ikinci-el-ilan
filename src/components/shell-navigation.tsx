"use client";

import { Bell, Compass, Heart, MessageCircle, MessagesSquare, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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

// The bars are identical for everyone, signed in or not (ADR-012): permission is enforced by the page, which
// shows a login card to signed-out visitors (components/login-required.tsx), never by hiding navigation.

/** Exposed for tests: which destinations each bar offers, in order. */
export const navigationHrefs = {
  header: headerItems.map((item) => item.href),
  mobile: mobileItems.map((item) => item.href),
};

export function HeaderNavigationLinks({ pathname }: { pathname?: string }) {
  return (
    <nav aria-label="Hesap ve ilanlar" className="campus-header-nav">
      {headerItems.map(({ href, label, icon: Icon }) => (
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
      <ButtonLink
        href={publish.href}
        className="campus-header-nav__publish"
        aria-current={pathname === publish.href ? "page" : undefined}
      >
        <Plus size={20} aria-hidden="true" />
        {publish.label}
      </ButtonLink>
    </nav>
  );
}

export function MobileNavigationLinks({ pathname }: { pathname?: string }) {
  return (
    <nav aria-label="Ana menü" className="campus-bottom-nav">
      <ul>
        {mobileItems.map(({ href, label, icon: Icon }) => {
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

export function HeaderNavigation() {
  return <HeaderNavigationLinks pathname={usePathname()} />;
}

export function MobileNavigation() {
  return <MobileNavigationLinks pathname={usePathname()} />;
}
