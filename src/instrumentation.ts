export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { logStartupWarnings } = await import('./features/auth/startup-checks');
  logStartupWarnings(process.env);
}
