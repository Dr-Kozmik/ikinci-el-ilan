import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTRAST_PAIRS, contrastRatio, DESIGN_TOKENS, relativeLuminance } from '@/features/ui/tokens';

const ROOT = process.cwd();

describe('WCAG 2.1 contrast calculation', () => {
  it('computes canonical luminance and contrast ratios', () => {
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 6);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 6);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#011a46', '#fc9000')).toBeGreaterThan(7.0);
  });

  it('proves white text on orange CTA fails WCAG AA (must always pair with --navy)', () => {
    expect(contrastRatio('#ffffff', DESIGN_TOKENS.accent)).toBeLessThan(4.5);
    expect(contrastRatio(DESIGN_TOKENS.navy, DESIGN_TOKENS.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.navy, DESIGN_TOKENS.accentHover)).toBeGreaterThanOrEqual(4.5);
  });

  it('proves turquoise --support on white fails AA text (use --support-ink on light surfaces)', () => {
    expect(contrastRatio(DESIGN_TOKENS.support, DESIGN_TOKENS.canvas)).toBeLessThan(4.5);
    expect(contrastRatio(DESIGN_TOKENS.supportInk, DESIGN_TOKENS.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DESIGN_TOKENS.support, DESIGN_TOKENS.navy)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Kampüs360 academic design token pairs meet WCAG AA', () => {
  it.each(CONTRAST_PAIRS)('$name meets >= $minRatio:1 ($level)', (pair) => {
    const ratio = contrastRatio(pair.foreground, pair.background);
    expect(
      ratio,
      `${pair.name} (${pair.foreground} on ${pair.background}) has ratio ${ratio.toFixed(2)}:1 < ${pair.minRatio}:1`,
    ).toBeGreaterThanOrEqual(pair.minRatio);
  });
});

describe('CSS stylesheets define academic tokens with zero forest/lime remnants', () => {
  const globalsCss = readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8');
  const forumCss = readFileSync(path.join(ROOT, 'src/app/forum/forum.css'), 'utf8');
  const adminCss = readFileSync(path.join(ROOT, 'src/app/yonetim/admin.css'), 'utf8');

  it('defines core navy, accent, support, and neutral tokens in globals.css', () => {
    for (const token of [
      '--canvas: #ffffff;',
      '--surface: #f4f7fc;',
      '--border: #dce4f0;',
      '--control-border: #6b7a95;',
      '--navy: #011a46;',
      '--navy-deep: #00112f;',
      '--navy-soft: #e8eef8;',
      '--accent: #fc9000;',
      '--accent-hover: #e88400;',
      '--support: #66e4c6;',
      '--support-soft: #e3f8f2;',
      '--support-ink: #0b5e50;',
      '--ink: #0b1a33;',
      '--muted: #4b5a74;',
      '--critical: #b02233;',
      '--focus: #011a46;',
    ]) {
      expect(globalsCss).toContain(token);
    }
  });

  it.each([
    ['src/app/globals.css', globalsCss],
    ['src/app/forum/forum.css', forumCss],
    ['src/app/yonetim/admin.css', adminCss],
  ])('%s contains zero legacy forest/lime tokens or green hex remnants', (_name, css) => {
    expect(css).not.toMatch(/--forest\b|--forest-deep\b|--forest-light\b|--lime\b|--lime-hover\b/);
    expect(css).not.toMatch(/--color-forest|--color-lime|campus-button--forest/);
    expect(css).not.toMatch(/#163c32|#0c3025|#d9ef83|#cde66c|#8ab32d|#eaf3cc|#f3f8e4|#edf8c4/i);
  });
});
