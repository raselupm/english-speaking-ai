/**
 * Light or dark, following the system setting (same approach as the app's client/src/lib/theme.js).
 * motion-brew's `dark:` variants and our styles key off the `dark` class on <html>.
 */
export function installTheme() {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const apply = () => document.documentElement.classList.toggle('dark', Boolean(mq && mq.matches));
  apply();
  mq?.addEventListener?.('change', apply);
}
