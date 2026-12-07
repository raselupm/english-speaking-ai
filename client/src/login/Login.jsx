import { useState } from 'react';
import { TiltCard } from 'motion-brew/tilt-card';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { clog } from '../lib/clog.js';

// Error codes the server puts in /login.html?error=… (server/auth.js). Keep in sync with that file.
const REASONS = {
  cancelled: 'Sign-in was cancelled. Please try again.',
  not_allowed: 'This Google account is not allowed on this server. Ask the admin.',
  email: 'Please use a Google account with a verified email.',
};
const FALLBACK_REASON = 'Sign-in did not work. Please try again.';

function errorFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get('error');
  } catch {
    return null;
  }
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-[22px] w-[22px] shrink-0">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z" />
    </svg>
  );
}

export default function Login() {
  // Read once: the server sends the error code in the URL and the page never changes it.
  const [code] = useState(() => {
    const c = errorFromUrl();
    if (c) clog('login_error_shown', { reason: c });
    return c;
  });
  const error = code ? REASONS[code] || FALLBACK_REASON : null;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <main className="relative z-10 grid min-h-dvh place-items-center px-4 py-6">
        <TiltCard
          maxTilt={6}
          glareOpacity={0.18}
          className="w-full max-w-[460px] rounded-[28px] border border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-900 px-6 py-8 text-center  backdrop-blur sm:px-[30px]"
        >
          <h1 className="m-0 mb-2 text-[2.1rem] leading-tight font-bold">
            Talk
            <span> with </span>
            <span className="text-zinc-900 dark:text-zinc-100">Sophia</span>
          </h1>

          <p className="mx-auto mb-6 max-w-[38ch] text-[1.05rem] text-zinc-600 dark:text-zinc-400">
            Speak English in <b className="text-zinc-900 dark:text-zinc-100">30 days</b>. Sign in to save your progress.
            <span lang="bn" className="mt-1.5 block text-[0.95rem] text-zinc-500">
              ৩০ দিনে ইংরেজিতে কথা বলা শিখুন। অগ্রগতি সংরক্ষণ করতে সাইন ইন করুন।
            </span>
          </p>

          {error && (
            <p
              role="alert"
              className="mb-4 rounded-2xl border border-red-600/40 dark:border-red-400/40 bg-red-600-600/10 dark:bg-red-600-400/10 px-4 py-3 text-left text-[0.95rem] text-zinc-900 dark:text-zinc-100"
            >
              {error}
            </p>
          )}

          {/* Plain link to the server's Google OAuth start (full page navigation, not fetch). */}
          <MagneticButton
            href="/auth/google"
            size="lg"
            variant="solid"
            strength={0.2}
            labelStrength={0.1}
            spotlight={false}
            onClick={() => clog('google_sign_in_click', {})}
            className="!rounded-full !bg-white !px-7 !text-[1.1rem] !font-bold !text-[#1f1f1f] "
          >
            <GoogleIcon />
            Sign in with Google
          </MagneticButton>

          <p className="mt-6 text-[0.85rem] text-zinc-500">
            A grown-up should sign in for children. We only use your name and email to save progress.
          </p>
        </TiltCard>
      </main>
    </div>
  );
}

