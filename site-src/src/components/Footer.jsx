import { REPO_URL } from '../content.js';

export default function Footer() {
  return (
    <footer className="pt-7 pb-12 text-center text-[0.95rem] text-zinc-500 dark:text-zinc-400">
      <div className="wrap">
        <p>
          সোফিয়া – শিশুদের জন্য ইংরেজিতে কথা বলার AI শিক্ষক। AI মডেল: Gemma (Google), কণ্ঠ: Kokoro, ৩D শিক্ষক: TalkingHead + MakeHuman। · <a href={REPO_URL} rel="noopener">GitHub</a>
        </p>
      </div>
    </footer>
  );
}
