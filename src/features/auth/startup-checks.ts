/**
 * Boot-time configuration warnings (docs/AUDIT-2026-12.md F-06). Pure and side-effect free apart from the
 * injected logger, so it can be unit-tested; `src/instrumentation.ts` runs it once per server start.
 */
export function startupWarnings(env: Record<string, string | undefined>): string[] {
  const warnings: string[] = [];
  if (env.NODE_ENV === 'production' && !env.AUTH_TRUSTED_IP_HEADER?.trim()) {
    warnings.push(
      'auth_trusted_ip_header_missing: AUTH_TRUSTED_IP_HEADER is not set, so every client shares ONE OTP rate-limit bucket '
        + '(a single attacker can lock everybody out). Set it to the single-IP header your reverse proxy overwrites, e.g. x-real-ip.',
    );
  }
  return warnings;
}

export function logStartupWarnings(
  env: Record<string, string | undefined>,
  log: (line: string) => void = (line) => console.warn(line),
): number {
  const warnings = startupWarnings(env);
  for (const message of warnings) log(JSON.stringify({ level: 'warn', event: 'startup_config', message }));
  return warnings.length;
}
