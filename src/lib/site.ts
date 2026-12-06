/** Public base URL for metadata, robots and sitemap. Evaluated per request (never baked in at build time). */
export function siteUrl(): URL {
  try {
    return new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3000');
  } catch {
    return new URL('http://localhost:3000');
  }
}
