import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  HeaderNavigationLinks,
  MobileNavigationLinks,
  navigationHrefs,
  PrimaryNavigationLinks,
} from '@/components/shell-navigation';
import { FOOTER_LINKS, SiteFooter } from '@/components/site-footer';

describe('primary desktop navigation', () => {
  it('offers Ana Sayfa, Keşfet, and Forum in order', () => {
    expect(navigationHrefs.primary).toEqual(['/', '/kesfet', '/forum']);
    const html = renderToStaticMarkup(createElement(PrimaryNavigationLinks, { pathname: '/kesfet' }));
    expect(html).toContain('aria-label="Ana bağlantılar"');
    expect(html).toContain('Ana Sayfa');
    expect(html).toContain('Keşfet');
    expect(html).toContain('Forum');
    expect(html).toMatch(/aria-current="page"[^>]*href="\/kesfet"|href="\/kesfet"[^>]*aria-current="page"/);
  });

  it('marks Keşfet as current location on listing detail routes and Forum under /forum/*', () => {
    const listingDetail = renderToStaticMarkup(
      createElement(PrimaryNavigationLinks, { pathname: '/ilan/abc123' }),
    );
    expect(listingDetail).toMatch(/aria-current="location"[^>]*href="\/kesfet"|href="\/kesfet"[^>]*aria-current="location"/);

    const forumTopic = renderToStaticMarkup(
      createElement(PrimaryNavigationLinks, { pathname: '/forum/konu/abc' }),
    );
    expect(forumTopic).toMatch(/aria-current="location"[^>]*href="\/forum"|href="\/forum"[^>]*aria-current="location"/);
  });
});

describe('header account & actions navigation', () => {
  it('guest view renders Giriş yap, Kayıt ol, İlan paylaş and mobile Favoriler/Bildirimler (5 links)', () => {
    expect(navigationHrefs.guestHeader).toEqual([
      '/kaydedilenler',
      '/bildirimler',
      '/giris',
      '/kayit',
      '/ilan/yeni',
    ]);
    const html = renderToStaticMarkup(
      createElement(HeaderNavigationLinks, { pathname: '/', viewer: 'guest' }),
    );
    expect(html).toContain('aria-label="Hesap ve ilanlar"');
    expect(html).toContain('Giriş yap');
    expect(html).toContain('Kayıt ol');
    expect(html).toContain('İlan paylaş');
    expect(html).toContain('aria-label="Favoriler"');
    expect(html).toContain('aria-label="Bildirimler"');
    for (const href of navigationHrefs.guestHeader) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toContain('href="/mesajlar"');
    expect(html).not.toContain('href="/profil"');
  });

  it('member view renders Favoriler, Mesajlar, Bildirimler with unread counts, Profil menu trigger, and İlan paylaş', () => {
    expect(navigationHrefs.memberHeader).toEqual([
      '/kaydedilenler',
      '/mesajlar',
      '/bildirimler',
      '/profil',
      '/ilan/yeni',
    ]);
    const html = renderToStaticMarkup(
      createElement(HeaderNavigationLinks, {
        pathname: '/bildirimler',
        viewer: 'member',
        unreadNotifications: 4,
        unreadMessages: 2,
        isStaff: true,
        displayName: 'A**** Y****',
      }),
    );
    expect(html).toContain('aria-label="Favoriler"');
    expect(html).toContain('aria-label="Mesajlar (2 okunmamış)"');
    expect(html).toContain('aria-label="Bildirimler (4 okunmamış)"');
    expect(html).toContain('aria-label="Profil (A**** Y****)"');
    expect(html).toContain('aria-label="Profil menüsü"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('İlan paylaş');
    expect(html).toContain('>4<');
    expect(html).toContain('>2<');
    expect(html).not.toContain('Giriş yap');
    expect(html).not.toContain('Kayıt ol');
  });

  it('caps large unread counts at 99+', () => {
    const html = renderToStaticMarkup(
      createElement(HeaderNavigationLinks, {
        pathname: '/',
        viewer: 'member',
        unreadNotifications: 120,
        unreadMessages: 105,
      }),
    );
    expect(html).toContain('99+');
  });
});

describe('mobile bottom navigation', () => {
  it('keeps five tabs: Keşfet, Forum, İlan paylaş, Mesajlar, Profil', () => {
    expect(navigationHrefs.mobile).toEqual(['/kesfet', '/forum', '/ilan/yeni', '/mesajlar', '/profil']);
    expect(navigationHrefs.mobile).not.toContain('/kaydedilenler');

    const html = renderToStaticMarkup(
      createElement(MobileNavigationLinks, { pathname: '/forum/konu/abc', unreadMessages: 3 }),
    );
    expect(html).toContain('aria-label="Ana menü"');
    for (const label of ['Keşfet', 'Forum', 'İlan paylaş', 'Mesajlar', 'Profil']) {
      expect(html).toContain(label);
    }
    expect(html).toMatch(/aria-current="location"[^>]*href="\/forum"|href="\/forum"[^>]*aria-current="location"/);
    expect(html).toContain('aria-label="Mesajlar (3 okunmamış)"');
    expect(html).toContain('>3<');
  });
});

describe('site footer', () => {
  it('renders all static info links and the independent student platform disclaimer', () => {
    const html = renderToStaticMarkup(createElement(SiteFooter));
    for (const { href, label } of FOOTER_LINKS) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(label);
    }
    expect(html).toContain(
      'Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi&#x27;nin resmî hizmeti değildir.',
    );
  });
});
