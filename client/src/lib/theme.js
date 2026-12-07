/**
 * Light or dark, following the system setting (motion-brew's `dark:` variants key off the `dark` class on <html>).
 * Called once at startup by both entry points. Updates live if the system setting changes.
 */
export function installTheme() {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const apply = () => document.documentElement.classList.toggle('dark', Boolean(mq && mq.matches));
  apply();
  mq?.addEventListener?.('change', apply);
}
