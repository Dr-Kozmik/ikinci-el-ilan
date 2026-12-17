export const DESIGN_TOKENS = {
  canvas: '#ffffff',
  surface: '#f4f7fc',
  border: '#dce4f0',
  controlBorder: '#6b7a95',
  navy: '#011a46',
  navyDeep: '#00112f',
  navyRaised: '#0a2a62',
  navyLine: '#2b4c85',
  navySoft: '#e8eef8',
  onDarkMuted: '#d6e0f0',
  onDarkBorder: '#8aa0c4',
  accent: '#fc9000',
  accentHover: '#e88400',
  accentBorder: '#b06400',
  accentInk: '#9a4f00',
  support: '#66e4c6',
  supportSoft: '#e3f8f2',
  supportInk: '#0b5e50',
  ink: '#0b1a33',
  muted: '#4b5a74',
  critical: '#b02233',
  criticalSoft: '#fdf2f4',
  attentionSoft: '#fff2dc',
  attentionInk: '#7a4200',
  focus: '#011a46',
  heroSubtitle: '#d6e0f0',
} as const;

export type DesignTokenName = keyof typeof DESIGN_TOKENS;

export type ContrastPair = {
  readonly name: string;
  readonly foreground: string;
  readonly background: string;
  readonly minRatio: number;
  readonly level: 'AA-text' | 'AA-large-or-ui';
};

export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  {
    name: 'CTA foreground (--navy on --accent)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.accent,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'CTA hover foreground (--navy on --accent-hover)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.accentHover,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'White text on primary navy (--canvas on --navy)',
    foreground: DESIGN_TOKENS.canvas,
    background: DESIGN_TOKENS.navy,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'White text on deep navy (--canvas on --navy-deep)',
    foreground: DESIGN_TOKENS.canvas,
    background: DESIGN_TOKENS.navyDeep,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Turquoise highlight on dark navy (--support on --navy)',
    foreground: DESIGN_TOKENS.support,
    background: DESIGN_TOKENS.navy,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Navy text on turquoise badge (--navy on --support)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.support,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Hero supporting text on navy (--hero-subtitle on --navy)',
    foreground: DESIGN_TOKENS.heroSubtitle,
    background: DESIGN_TOKENS.navy,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Body text on white (--ink on --canvas)',
    foreground: DESIGN_TOKENS.ink,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Body text on surface (--ink on --surface)',
    foreground: DESIGN_TOKENS.ink,
    background: DESIGN_TOKENS.surface,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Navy headings/links on white (--navy on --canvas)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Navy headings/links on surface (--navy on --surface)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.surface,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Navy text on navy-soft tint (--navy on --navy-soft)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.navySoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Navy text on turquoise-soft tint (--navy on --support-soft)',
    foreground: DESIGN_TOKENS.navy,
    background: DESIGN_TOKENS.supportSoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Support-ink text on white (--support-ink on --canvas)',
    foreground: DESIGN_TOKENS.supportInk,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Support-ink text on surface (--support-ink on --surface)',
    foreground: DESIGN_TOKENS.supportInk,
    background: DESIGN_TOKENS.surface,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Positive badge text (--support-ink on --support-soft)',
    foreground: DESIGN_TOKENS.supportInk,
    background: DESIGN_TOKENS.supportSoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Wordmark accent text on white (--accent-ink on --canvas)',
    foreground: DESIGN_TOKENS.accentInk,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Wordmark accent text on surface (--accent-ink on --surface)',
    foreground: DESIGN_TOKENS.accentInk,
    background: DESIGN_TOKENS.surface,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Muted text on white (--muted on --canvas)',
    foreground: DESIGN_TOKENS.muted,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Muted text on surface (--muted on --surface)',
    foreground: DESIGN_TOKENS.muted,
    background: DESIGN_TOKENS.surface,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Error text on white (--critical on --canvas)',
    foreground: DESIGN_TOKENS.critical,
    background: DESIGN_TOKENS.canvas,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Error text on error tint (--critical on --critical-soft)',
    foreground: DESIGN_TOKENS.critical,
    background: DESIGN_TOKENS.criticalSoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'White text on danger button (--canvas on --critical)',
    foreground: DESIGN_TOKENS.canvas,
    background: DESIGN_TOKENS.critical,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Attention badge text (--attention-ink on --attention-soft)',
    foreground: DESIGN_TOKENS.attentionInk,
    background: DESIGN_TOKENS.attentionSoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Control border on white (--control-border on --canvas)',
    foreground: DESIGN_TOKENS.controlBorder,
    background: DESIGN_TOKENS.canvas,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
  {
    name: 'Control border on surface (--control-border on --surface)',
    foreground: DESIGN_TOKENS.controlBorder,
    background: DESIGN_TOKENS.surface,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
  {
    name: 'CTA border on white (--accent-border on --canvas)',
    foreground: DESIGN_TOKENS.accentBorder,
    background: DESIGN_TOKENS.canvas,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
  {
    name: 'Header/footer/bottom-nav text on navy (--on-dark-muted on --navy)',
    foreground: DESIGN_TOKENS.onDarkMuted,
    background: DESIGN_TOKENS.navy,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Text on raised navy (--canvas on --navy-raised)',
    foreground: DESIGN_TOKENS.canvas,
    background: DESIGN_TOKENS.navyRaised,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Active nav turquoise on raised navy (--support on --navy-raised)',
    foreground: DESIGN_TOKENS.support,
    background: DESIGN_TOKENS.navyRaised,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Poster orange headline/slogan on navy (--accent on --navy)',
    foreground: DESIGN_TOKENS.accent,
    background: DESIGN_TOKENS.navy,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Muted text on navy tint (--muted on --navy-soft)',
    foreground: DESIGN_TOKENS.muted,
    background: DESIGN_TOKENS.navySoft,
    minRatio: 4.5,
    level: 'AA-text',
  },
  {
    name: 'Turquoise focus ring on navy (--support on --navy)',
    foreground: DESIGN_TOKENS.support,
    background: DESIGN_TOKENS.navy,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
  {
    name: 'Button border on dark surfaces (--on-dark-border on --navy)',
    foreground: DESIGN_TOKENS.onDarkBorder,
    background: DESIGN_TOKENS.navy,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
  {
    name: 'Navy focus ring on white (--focus on --canvas)',
    foreground: DESIGN_TOKENS.focus,
    background: DESIGN_TOKENS.canvas,
    minRatio: 3.0,
    level: 'AA-large-or-ui',
  },
] as const;

export function parseHexColor(hex: string): [number, number, number] {
  const normalized = hex.trim().replace(/^#/, '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }

  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.1 relative luminance in [0, 1]. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

/** WCAG 2.1 contrast ratio in [1, 21]. */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
