import { MagneticButton } from 'motion-brew/magnetic-button';
import { APP_URL } from '../content.js';

const links = [
  ['#why', 'কেন বানালাম'],
  ['#what', 'কী করে'],
  ['#how', 'কীভাবে শেখায়'],
  ['#screens', 'স্ক্রিনশট'],
  ['#install', 'ইনস্টল'],
  ['#faq', 'প্রশ্নোত্তর'],
];

export default function Nav() {
  return (
    <nav className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80">
      <div className="wrap flex flex-wrap items-center justify-between gap-3 py-3">
        <a href="#top" className="text-xl font-extrabold text-zinc-900 no-underline sm:text-2xl dark:text-zinc-100">
          <span>Sophia</span> সোফিয়া
        </a>
        <div className="hidden flex-wrap gap-x-5 gap-y-2 min-[860px]:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} className="font-semibold text-zinc-600 no-underline hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white">
              {label}
            </a>
          ))}
        </div>
        <MagneticButton href={APP_URL} rel="noopener" variant="solid" size="sm" className="no-underline">
          অনলাইনে শুরু করুন
        </MagneticButton>
      </div>
    </nav>
  );
}
