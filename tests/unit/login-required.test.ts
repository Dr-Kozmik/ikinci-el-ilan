import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { signupHref } from '@/components/guest-cta';
import { LoginRequired, loginRequiredHref } from '@/components/login-required';

describe('loginRequiredHref', () => {
  it('returns to the exact gated path including its query', () => {
    expect(loginRequiredHref('/mesajlar')).toBe('/giris?next=%2Fmesajlar');
    expect(loginRequiredHref('/forum/yeni?kategori=genel')).toBe('/giris?next=%2Fforum%2Fyeni%3Fkategori%3Dgenel');
  });

  it('falls back to /kesfet for anything that is not a safe in-app path', () => {
    for (const bad of ['https://evil.example/', '//evil.example', '/\\evil', '/baska', '/profil/../x']) {
      expect(loginRequiredHref(bad)).toBe('/giris?next=%2Fkesfet');
    }
  });
});

describe('LoginRequired', () => {
  it('renders heading, default copy, login button and a way back, without member data', () => {
    const html = renderToStaticMarkup(createElement(LoginRequired, { title: 'Mesajlarını görmek için giriş yap', path: '/mesajlar' }));
    expect(html).toMatch(/<h1[^>]*>Mesajlarını görmek için giriş yap<\/h1>/);
    expect(html).toContain('Bu sayfa kampüs e-postanla giriş yapan üyelere açık.');
    expect(html).toMatch(/href="\/giris\?next=%2Fmesajlar"[^>]*>Giriş yap</);
    expect(html).toMatch(/href="\/kesfet"[^>]*>Keşfet&#x27;e dön</);
    expect(html).toMatch(/href="\/kayit\?next=%2Fmesajlar"[^>]*>Kayıt ol</);
  });
});

describe('signupHref', () => {
  it('keeps the return path safe like the login link', () => {
    expect(signupHref('/forum/yeni')).toBe('/kayit?next=%2Fforum%2Fyeni');
    expect(signupHref('https://evil.example/')).toBe('/kayit?next=%2Fkesfet');
  });
});
