import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeaderNavigationLinks, MobileNavigationLinks, navigationHrefs } from '@/components/shell-navigation';

describe('shell navigation (owner decision: option A)', () => {
  it('mobile bottom bar swaps Favoriler for Forum and keeps five slots', () => {
    expect(navigationHrefs.mobile).toEqual(['/kesfet', '/forum', '/ilan/yeni', '/mesajlar', '/profil']);
    expect(navigationHrefs.mobile).not.toContain('/kaydedilenler');
  });

  it('header keeps favorites (heart) and notifications (bell) and gains Forum', () => {
    expect(navigationHrefs.header).toEqual(['/kaydedilenler', '/forum', '/mesajlar', '/bildirimler', '/profil']);
  });

  it('renders labelled links and marks the forum as current under /forum/*', () => {
    const mobile = renderToStaticMarkup(createElement(MobileNavigationLinks, { pathname: '/forum/konu/abc' }));
    expect(mobile).toContain('Forum');
    expect(mobile).toMatch(/aria-current="location"[^>]*href="\/forum"|href="\/forum"[^>]*aria-current="location"/);
    const header = renderToStaticMarkup(createElement(HeaderNavigationLinks, { pathname: '/bildirimler' }));
    expect(header).toContain('aria-label="Forum"');
    expect(header).toContain('aria-label="Bildirimler"');
    expect(header).toContain('aria-label="Favoriler"');
  });
});

describe('navigation is identical for everyone (ADR-012)', () => {
  it('has no guest variant: same items, order and labels whether or not anyone is signed in', () => {
    expect(Object.keys(navigationHrefs).sort()).toEqual(['header', 'mobile']);
    const header = renderToStaticMarkup(createElement(HeaderNavigationLinks, { pathname: '/mesajlar' }));
    const mobile = renderToStaticMarkup(createElement(MobileNavigationLinks, { pathname: '/mesajlar' }));
    for (const href of ['/mesajlar', '/bildirimler', '/profil', '/kaydedilenler', '/ilan/yeni']) {
      expect(header).toContain(`href="${href}"`);
    }
    for (const label of ['Keşfet', 'Forum', 'İlan ver', 'Mesajlar', 'Profil']) expect(mobile).toContain(label);
    expect(header).not.toContain('Giriş yap');
    expect(mobile).not.toContain('Giriş yap');
    expect(mobile).not.toContain('/giris');
  });
});
