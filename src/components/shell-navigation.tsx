"use client";

import {
  Bell,
  ChevronDown,
  Compass,
  Heart,
  Inbox,
  LayoutList,
  LogOut,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "./ui/button";

export type HeaderStatus = {
  authenticated: boolean;
  unreadNotifications: number;
  unreadMessages: number;
  isStaff: boolean;
  displayName: string | null;
};

const INITIAL_HEADER_STATUS: HeaderStatus = {
  authenticated: false,
  unreadNotifications: 0,
  unreadMessages: 0,
  isStaff: false,
  displayName: null,
};

const primaryItems = [
  { href: "/", label: "Ana Sayfa" },
  { href: "/kesfet", label: "Keşfet" },
  { href: "/forum", label: "Forum" },
] as const;

const explore = { href: "/kesfet", label: "Keşfet", icon: Compass };
const favorites = { href: "/kaydedilenler", label: "Favoriler", icon: Heart };
const forum = { href: "/forum", label: "Forum", icon: MessagesSquare };
const publish = { href: "/ilan/yeni", label: "İlan paylaş", icon: Plus };
const messages = { href: "/mesajlar", label: "Mesajlar", icon: MessageCircle };
const notifications = { href: "/bildirimler", label: "Bildirimler", icon: Bell };
const profile = { href: "/profil", label: "Profil", icon: UserRound };

const mobileItems = [explore, forum, publish, messages, profile] as const;

/** Exposed for unit tests: destinations offered by each navigation bar in order. */
export const navigationHrefs = {
  primary: primaryItems.map((item) => item.href),
  guestHeader: [favorites.href, notifications.href, "/giris", "/kayit", publish.href] as const,
  memberHeader: [favorites.href, messages.href, notifications.href, profile.href, publish.href] as const,
  mobile: mobileItems.map((item) => item.href),
};

function formatUnreadCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

// Shared client store so HeaderNavigation and MobileNavigation trigger a single request.
let cachedStatus: HeaderStatus = INITIAL_HEADER_STATUS;
let inflightFetch: Promise<HeaderStatus> | null = null;
const listeners = new Set<(status: HeaderStatus) => void>();

function notifyListeners(next: HeaderStatus) {
  cachedStatus = next;
  for (const listener of listeners) {
    listener(next);
  }
}

async function fetchHeaderStatus(): Promise<HeaderStatus> {
  if (inflightFetch) return inflightFetch;
  inflightFetch = fetch("/api/header-status", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) return cachedStatus;
      const data = (await res.json()) as Partial<HeaderStatus>;
      const next: HeaderStatus = {
        authenticated: Boolean(data.authenticated),
        unreadNotifications: Math.max(0, Number(data.unreadNotifications ?? 0)),
        unreadMessages: Math.max(0, Number(data.unreadMessages ?? 0)),
        isStaff: Boolean(data.isStaff),
        displayName: typeof data.displayName === "string" ? data.displayName : null,
      };
      notifyListeners(next);
      return next;
    })
    .catch(() => cachedStatus)
    .finally(() => {
      inflightFetch = null;
    });
  return inflightFetch;
}

function useHeaderStatus(pathname?: string): HeaderStatus {
  const [status, setStatus] = useState<HeaderStatus>(cachedStatus);

  useEffect(() => {
    listeners.add(setStatus);
    void fetchHeaderStatus();
    const onFocus = () => {
      void fetchHeaderStatus();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      listeners.delete(setStatus);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    if (pathname) {
      void fetchHeaderStatus();
    }
  }, [pathname]);

  return status;
}

export function PrimaryNavigationLinks({ pathname }: { pathname?: string }) {
  return (
    <nav aria-label="Ana bağlantılar" className="campus-primary-nav">
      {primaryItems.map(({ href, label }) => {
        const isCurrent =
          pathname === href
            ? "page"
            : href === "/kesfet" && pathname?.startsWith("/ilan/") && pathname !== publish.href
              ? "location"
              : href !== "/" && pathname?.startsWith(`${href}/`)
                ? "location"
                : undefined;

        return (
          <Link key={href} href={href} aria-current={isCurrent}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export type HeaderNavigationLinksProps = {
  pathname?: string;
  viewer?: "guest" | "member";
  unreadNotifications?: number;
  unreadMessages?: number;
  isStaff?: boolean;
  displayName?: string | null;
  onSignedOut?: () => void;
};

export function HeaderNavigationLinks({
  pathname,
  viewer = "guest",
  unreadNotifications = 0,
  unreadMessages = 0,
  isStaff = false,
  displayName = null,
  onSignedOut,
}: HeaderNavigationLinksProps) {
  const currentPath = pathname ?? "";
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const menuOpen = openMenuPath === currentPath;
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  async function handleMenuSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (response.ok) {
        setOpenMenuPath(null);
        notifyListeners(INITIAL_HEADER_STATUS);
        onSignedOut?.();
        return;
      }
    } catch {
      // Allow retry if offline
    }
    setSigningOut(false);
  }

  useEffect(() => {
    if (!menuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenuPath(null);
        toggleRef.current?.focus();
      }
    }

    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenMenuPath(null);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [menuOpen]);

  const currentFor = (href: string) =>
    pathname === href ? "page" : pathname?.startsWith(`${href}/`) ? "location" : undefined;

  if (viewer === "member") {
    const messagesLabel =
      unreadMessages > 0 ? `${messages.label} (${unreadMessages} okunmamış)` : messages.label;
    const notificationsLabel =
      unreadNotifications > 0
        ? `${notifications.label} (${unreadNotifications} okunmamış)`
        : notifications.label;
    const profileLabel = displayName ? `${profile.label} (${displayName})` : profile.label;

    return (
      <nav aria-label="Hesap ve ilanlar" className="campus-header-nav">
        <Link
          href={favorites.href}
          aria-label={favorites.label}
          aria-current={currentFor(favorites.href)}
          className="campus-header-nav__icon"
        >
          <Heart size={20} aria-hidden="true" />
        </Link>

        <Link
          href={messages.href}
          aria-label={messagesLabel}
          aria-current={currentFor(messages.href)}
          className="campus-header-nav__icon campus-header-nav__desktop-only"
        >
          <MessageCircle size={20} aria-hidden="true" />
          {unreadMessages > 0 && (
            <span className="campus-nav-badge" aria-hidden="true">
              {formatUnreadCount(unreadMessages)}
            </span>
          )}
        </Link>

        <Link
          href={notifications.href}
          aria-label={notificationsLabel}
          aria-current={currentFor(notifications.href)}
          className="campus-header-nav__icon"
        >
          <Bell size={20} aria-hidden="true" />
          {unreadNotifications > 0 && (
            <span className="campus-nav-badge" aria-hidden="true">
              {formatUnreadCount(unreadNotifications)}
            </span>
          )}
        </Link>

        <div ref={menuRef} className="campus-profile-menu campus-header-nav__desktop-only">
          <div className="campus-profile-menu__trigger">
            <Link
              href={profile.href}
              aria-label={profileLabel}
              aria-current={currentFor(profile.href)}
              className="campus-profile-menu__link"
            >
              <UserRound size={20} aria-hidden="true" />
            </Link>
            <button
              ref={toggleRef}
              type="button"
              aria-label="Profil menüsü"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-controls="campus-profile-menu-list"
              onClick={() => setOpenMenuPath((prev) => (prev === currentPath ? null : currentPath))}
              className="campus-profile-menu__toggle"
            >
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>
          {menuOpen && (
            <div
              id="campus-profile-menu-list"
              role="menu"
              aria-label="Profil menüsü"
              className="campus-profile-menu__dropdown"
            >
              {displayName && <div className="campus-profile-menu__header">{displayName}</div>}
              <Link
                href="/profil"
                role="menuitem"
                aria-current={pathname === "/profil" ? "page" : undefined}
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <UserRound size={16} aria-hidden="true" />
                Profilim
              </Link>
              <Link
                href="/profil/ilanlarim"
                role="menuitem"
                aria-current={pathname === "/profil/ilanlarim" ? "page" : undefined}
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <LayoutList size={16} aria-hidden="true" />
                İlanlarım
              </Link>
              <Link
                href="/profil/talepler"
                role="menuitem"
                aria-current={pathname === "/profil/talepler" ? "page" : undefined}
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <Inbox size={16} aria-hidden="true" />
                Taleplerim
              </Link>
              <Link
                href="/kaydedilenler"
                role="menuitem"
                aria-current={pathname === "/kaydedilenler" ? "page" : undefined}
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <Heart size={16} aria-hidden="true" />
                Favorilerim
              </Link>
              <Link
                href="/profil#forum-paylasimlarim"
                role="menuitem"
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <MessagesSquare size={16} aria-hidden="true" />
                Forum paylaşımlarım
              </Link>
              <Link
                href="/profil#profil-duzenle"
                role="menuitem"
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <Pencil size={16} aria-hidden="true" />
                Profili düzenle
              </Link>
              <Link
                href="/ayarlar"
                role="menuitem"
                aria-current={pathname === "/ayarlar" ? "page" : undefined}
                onClick={() => setOpenMenuPath(null)}
                className="campus-profile-menu__item"
              >
                <Settings size={16} aria-hidden="true" />
                Ayarlar
              </Link>
              {isStaff && (
                <Link
                  href="/yonetim"
                  role="menuitem"
                  aria-current={currentFor("/yonetim")}
                  onClick={() => setOpenMenuPath(null)}
                  className="campus-profile-menu__item"
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  Yönetim paneli
                </Link>
              )}
              <div className="mt-1 border-t border-[var(--border)] pt-1">
                <button
                  type="button"
                  role="menuitem"
                  disabled={signingOut}
                  onClick={() => void handleMenuSignOut()}
                  className="campus-profile-menu__item cursor-pointer border-0 bg-transparent text-left"
                >
                  <LogOut size={16} aria-hidden="true" />
                  {signingOut ? "Çıkış yapılıyor…" : "Çıkış yap"}
                </button>
              </div>
            </div>
          )}
        </div>

        <ButtonLink
          href={publish.href}
          variant="primary"
          className="campus-header-nav__publish"
          aria-current={pathname === publish.href ? "page" : undefined}
        >
          <Plus size={18} aria-hidden="true" />
          {publish.label}
        </ButtonLink>
      </nav>
    );
  }

  return (
    <nav aria-label="Hesap ve ilanlar" className="campus-header-nav">
      <Link
        href={favorites.href}
        aria-label={favorites.label}
        aria-current={currentFor(favorites.href)}
        className="campus-header-nav__icon campus-header-nav__mobile-only"
      >
        <Heart size={20} aria-hidden="true" />
      </Link>
      <Link
        href={notifications.href}
        aria-label={notifications.label}
        aria-current={currentFor(notifications.href)}
        className="campus-header-nav__icon campus-header-nav__mobile-only"
      >
        <Bell size={20} aria-hidden="true" />
      </Link>
      <ButtonLink
        href="/giris"
        variant="ghost"
        size="sm"
        className="campus-header-nav__desktop-only"
        aria-current={pathname === "/giris" ? "page" : undefined}
      >
        Giriş yap
      </ButtonLink>
      <ButtonLink
        href="/kayit"
        variant="secondary"
        size="sm"
        className="campus-header-nav__desktop-only"
        aria-current={pathname === "/kayit" ? "page" : undefined}
      >
        Kayıt ol
      </ButtonLink>
      <ButtonLink
        href={publish.href}
        variant="primary"
        className="campus-header-nav__publish"
        aria-current={pathname === publish.href ? "page" : undefined}
      >
        <Plus size={18} aria-hidden="true" />
        {publish.label}
      </ButtonLink>
    </nav>
  );
}

export type MobileNavigationLinksProps = {
  pathname?: string;
  unreadMessages?: number;
};

export function MobileNavigationLinks({ pathname, unreadMessages = 0 }: MobileNavigationLinksProps) {
  return (
    <nav aria-label="Ana menü" className="campus-bottom-nav">
      <ul>
        {mobileItems.map(({ href, label, icon: Icon }) => {
          const isExplore =
            href === explore.href &&
            (pathname === "/" || (pathname?.startsWith("/ilan/") && pathname !== publish.href));
          const current =
            pathname === href
              ? "page"
              : isExplore || pathname?.startsWith(`${href}/`)
                ? "location"
                : undefined;
          const showBadge = href === messages.href && unreadMessages > 0;

          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current}
                aria-label={showBadge ? `${label} (${unreadMessages} okunmamış)` : undefined}
                className={href === publish.href ? "campus-bottom-nav__publish" : undefined}
              >
                <span className="campus-bottom-nav__icon">
                  <Icon size={21} aria-hidden="true" />
                  {showBadge && (
                    <span className="campus-bottom-nav__badge" aria-hidden="true">
                      {formatUnreadCount(unreadMessages)}
                    </span>
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function PrimaryNavigation() {
  return <PrimaryNavigationLinks pathname={usePathname()} />;
}

export function HeaderNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const status = useHeaderStatus(pathname);

  return (
    <HeaderNavigationLinks
      pathname={pathname}
      viewer={status.authenticated ? "member" : "guest"}
      unreadNotifications={status.unreadNotifications}
      unreadMessages={status.unreadMessages}
      isStaff={status.isStaff}
      displayName={status.displayName}
      onSignedOut={() => {
        router.replace("/giris");
        router.refresh();
      }}
    />
  );
}

export function MobileNavigation() {
  const pathname = usePathname();
  const status = useHeaderStatus(pathname);

  return (
    <MobileNavigationLinks
      pathname={pathname}
      unreadMessages={status.authenticated ? status.unreadMessages : 0}
    />
  );
}
