import { BlurText } from 'motion-brew/blur-text';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { APP_URL } from '../content.js';

export default function Hero() {
  return (
    <header id="top" className="pt-12 pb-16 min-[900px]:pt-16">
      <div className="wrap grid items-center gap-11 min-[900px]:grid-cols-[1.05fr_1fr]">
        <div>
          <span className="kicker">৪ থেকে ১৬ বছরের শিশুদের জন্য</span>
          <BlurText
            as="h1"
            by="word"
            trigger="mount"
            stagger={0.06}
            className="text-[clamp(2.2rem,5vw,3.6rem)] leading-tight font-extrabold"
            text="৩০ দিনে ইংরেজিতে কথা বলা – একজন বন্ধুর মতো AI শিক্ষকের সাথে"
          />
          <p className="lead mt-4">সোফিয়া একজন ৩D শিক্ষক, যে শিশুর কথা শোনে, স্বাভাবিক কণ্ঠে উত্তর দেয়, ভুল হলে আদর করে শুধরে দেয় আর সঠিক বাক্যটা আবার বলায়। কোনো টাইপিং নেই – শুধু কথা বলা।</p>
          <div className="my-6 flex flex-wrap gap-3">
            <MagneticButton href={APP_URL} rel="noopener" variant="solid" size="lg" className="no-underline">
              অনলাইনে শুরু করুন
            </MagneticButton>
            <MagneticButton href="#install" variant="outline" size="lg" className="no-underline">
              নিজের কম্পিউটারে ইনস্টল
            </MagneticButton>
          </div>
          <ul className="flex flex-wrap gap-2.5">
            {['বয়স অনুযায়ী পাঠ', 'ভুল শুধরে দেয়', 'নিজের কম্পিউটারে চলে', 'বিনামূল্যের AI মডেল'].map((b) => (
              <li key={b} className="rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-[0.95rem] font-semibold dark:border-zinc-800 dark:bg-zinc-900">
                {b}
              </li>
            ))}
          </ul>
        </div>
        <img className="shot" src="/images/lesson.jpg" alt="সোফিয়া একটি পাঠে কথা বলছে, নিচে কারাওকে সাবটাইটেল" width="1512" height="740" />
      </div>
    </header>
  );
}
