import { Mic, UserRound, CalendarDays, Repeat, Captions, Timer, Cpu, Lock, SlidersHorizontal, Info, ChevronDown, Globe, Monitor } from 'lucide-react';
import { TiltCard } from 'motion-brew/tilt-card';
import { BlurText } from 'motion-brew/blur-text';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { APP_URL, REPO_URL } from '../content.js';

export function Why() {
  const cards = [
    ['১', 'অনুশীলনের সঙ্গী নেই', 'কথা বলা শিখতে প্রতিদিন কথা বলতে হয়। সোফিয়া দিনের যেকোনো সময়, যতক্ষণ দরকার, ধৈর্য ধরে কথা বলে।'],
    ['২', 'ভুলের ভয়', 'সোফিয়া কখনো বকা দেয় না। ভুল হলে হাসিমুখে সঠিকটা বলে দেয়, তারপর শিশুকে নিজে বলতে উৎসাহ দেয়।'],
    ['৩', 'ভালো টিউটর ব্যয়বহুল', 'সোফিয়া বিনামূল্যের ওপেন-সোর্স AI মডেলে নিজের কম্পিউটারেই চলতে পারে – মাসিক সাবস্ক্রিপশন লাগে না।'],
  ];
  return (
    <section id="why" className="section">
      <div className="wrap">
        <span className="kicker">কেন বানালাম</span>
        <h2 className="h2">আমাদের শিশুরা ইংরেজি জানে, কিন্তু বলতে ভয় পায়</h2>
        <p className="lead mt-4">স্কুলে বছরের পর বছর ব্যাকরণ আর লেখা শেখানো হয়, কিন্তু কথা বলার সুযোগ খুব কম। বাসায় ইংরেজিতে কথা বলার মতো কেউ থাকে না, আর ভুল করার ভয়ে অনেকে চুপ করে থাকে।</p>
        <div className="mt-7 grid gap-4.5 min-[860px]:grid-cols-3">
          {cards.map(([num, title, text]) => (
            <TiltCard key={title} maxTilt={6} glareOpacity={0.18} className="panel relative overflow-hidden p-6">
              <div className="text-4xl leading-none font-extrabold text-zinc-900 dark:text-zinc-100">{num}</div>
              <h3 className="mt-3 text-xl">{title}</h3>
              <p className="mt-2 text-zinc-600 dark:text-zinc-400">{text}</p>
            </TiltCard>
          ))}
        </div>
      </div>
    </section>
  );
}

export function What() {
  const features = [
    [Mic, 'শুধু কথা বলুন', 'মাইক্রোফোনে কথা বললেই সোফিয়া শোনে। টাইপ করার দরকার নেই – ছোট শিশুরাও সহজে ব্যবহার করতে পারে।'],
    [UserRound, '৩D শিক্ষক, স্বাভাবিক কণ্ঠ', 'বাস্তব মানুষের মতো ৩D শিক্ষক, যার ঠোঁট প্রতিটি শব্দের সাথে মেলে। কণ্ঠ রোবটের মতো নয় – স্বাভাবিক।'],
    [CalendarDays, '৩০ দিনের পাঠ পরিকল্পনা', 'বয়স অনুযায়ী চারটি আলাদা কোর্স (৪–৬, ৭–৯, ১০–১৩, ১৪–১৬)। প্রতিদিন নতুন শব্দ, বাক্যের ধরন, ব্যাকরণ আর কথোপকথন।'],
    [Repeat, 'ভুল শুধরে আবার বলায়', '"I goed" বললে সোফিয়া বলবে "We say: I went…" – আর সঠিক বাক্যটা না বলা পর্যন্ত পরের ধাপে যাবে না।'],
    [Captions, 'কারাওকে সাবটাইটেল', 'সোফিয়া যা বলে, তা বড় অক্ষরে এক লাইনে দেখায় – প্রতিটি শব্দ বলার সাথে সাথে রঙিন হয়। প্রতি পাঠে নতুন স্টাইল।'],
    [Timer, 'কথা বলার চ্যালেঞ্জ', '"এক মিনিট নিজের সম্পর্কে বলো" – টাইমার চলে, সোফিয়া চুপ করে শোনে, তারপর প্রশংসা আর একটি টিপস দেয়।'],
  ];
  return (
    <section id="what" className="section">
      <div className="wrap">
        <span className="kicker">কী করে</span>
        <h2 className="h2">সোফিয়ার বৈশিষ্ট্য</h2>
        <div className="mt-7 grid gap-4.5 sm:grid-cols-2 min-[960px]:grid-cols-3">
          {features.map(([Icon, title, text]) => (
            <TiltCard key={title} maxTilt={6} glareOpacity={0.18} className="panel relative overflow-hidden p-6">
              <div className="icon-box mb-3">
                <Icon className="size-6" aria-hidden="true" />
              </div>
              <h3 className="text-xl">{title}</h3>
              <p className="mt-2 text-zinc-600 dark:text-zinc-400">{text}</p>
            </TiltCard>
          ))}
        </div>
      </div>
    </section>
  );
}

export function How() {
  const steps = [
    ['বয়স আর দিন বেছে নিন', 'শিশুর বয়স দিলেই তার উপযোগী ৩০ দিনের পরিকল্পনা দেখা যায়। আগের দিন শেষ হলে পরের দিন খোলে।'],
    ['সোফিয়া নতুন শব্দ শেখায়', 'উদাহরণসহ এক-দুটি করে শব্দ, তারপর "Say it with me" – শিশু বললেই শব্দটি সবুজ হয়ে যায়।'],
    ['বাক্য আর ব্যাকরণ', '"How to say it" – বাক্যের ধরন শেখায়, যেমন "Yesterday I went to ___"। দরকারি ব্যাকরণ এক লাইনে বুঝিয়ে দেয়।'],
    ['ভুল হলে আবার বলা', 'হলুদ কার্ডে সঠিক বাক্যটি স্ক্রিনে থাকে। শিশু ঠিকভাবে না বলা পর্যন্ত সোফিয়া অপেক্ষা করে।'],
    ['কথা বলার চ্যালেঞ্জ', 'টাইমার ধরে টানা কথা বলা, সোফিয়াকে প্রশ্ন করা, বা দোকানে কেনাকাটার মতো রোল-প্লে।'],
    ['দিন শেষ!', 'যথেষ্ট শব্দ বলা আর চ্যালেঞ্জ শেষ হলে দিনটি সম্পূর্ণ হয় – কনফেটি, ট্রফি আর পরের দিনে যাওয়ার বোতাম।'],
  ];
  const numerals = ['১', '২', '৩', '৪', '৫', '৬'];
  const ages = [
    ['৪–৬', 'রং, প্রাণী, পরিবার, খাবার – ছোট ছোট বাক্য'],
    ['৭–৯', 'স্কুল, শখ, দিনের রুটিন, গতকাল কী করেছি'],
    ['১০–১৩ (Year 8)', '৩০ দিনের স্পোকেন ইংলিশ ওয়ার্কবুক: পরিচয়, পরিবার, কেনাকাটা, টেলিফোন, প্রেজেন্টেশন, বিতর্ক, শেষে স্পিকিং পরীক্ষা'],
    ['১৪–১৬', 'মতামত, প্রযুক্তি, ক্যারিয়ার, ইডিয়ম আর স্বাভাবিক কথোপকথন'],
  ];
  return (
    <section id="how" className="section">
      <div className="wrap">
        <span className="kicker">কীভাবে শেখায়</span>
        <h2 className="h2">একটি পাঠ যেভাবে চলে</h2>
        <ol className="mt-7 grid gap-3.5">
          {steps.map(([title, text], i) => (
            <li key={title} className="panel flex items-start gap-4 p-5">
              <span className="num-badge">{numerals[i]}</span>
              <div>
                <h3 className="text-xl">{title}</h3>
                <p className="mt-1 text-zinc-600 dark:text-zinc-400">{text}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-14 grid items-center gap-10 min-[900px]:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-2xl">বয়স অনুযায়ী আলাদা কোর্স</h3>
            <p className="lead mt-2">ছোটদের জন্য সহজ শব্দ আর খেলার ছলে শেখা, বড়দের জন্য মতামত দেওয়া, বিতর্ক আর প্রেজেন্টেশন।</p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse overflow-hidden rounded-2xl">
                <thead>
                  <tr>
                    <th className="table-cell font-bold text-zinc-500 dark:text-zinc-400">বয়স</th>
                    <th className="table-cell font-bold text-zinc-500 dark:text-zinc-400">যা শেখে</th>
                  </tr>
                </thead>
                <tbody>
                  {ages.map(([age, what]) => (
                    <tr key={age}>
                      <td className="table-cell font-bold">{age}</td>
                      <td className="table-cell text-zinc-600 dark:text-zinc-400">{what}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <img className="shot" src="/images/plan.jpg" alt="বয়স নির্বাচন আর ৩০ দিনের পরিকল্পনা" loading="lazy" width="1512" height="740" />
        </div>
      </div>
    </section>
  );
}

export function Screens() {
  const shots = [
    ['lesson', 'সোফিয়া কথা বলছে, রঙিন কারাওকে সাবটাইটেল', 'পাঠ চলছে – সোফিয়া কথা বলছে, প্রতিটি শব্দ বলার সাথে সাথে রঙিন হচ্ছে'],
    ['repeat', 'ভুল শুধরে সঠিক বাক্যটি আবার বলার কার্ড', '"I goed" বলার পর – সোফিয়া সঠিক বাক্যটি বলে দেয়, স্ক্রিনের কার্ডে দেখে আবার বলতে হয়'],
    ['challenge', 'টাইমারসহ কথা বলার চ্যালেঞ্জ', 'কথা বলার চ্যালেঞ্জ – টাইমার চলছে, সোফিয়া চুপ করে শুনছে'],
    ['complete', 'দিন সম্পূর্ণ, পরের দিনে যাওয়ার বোতাম', 'দিন সম্পূর্ণ! সব শব্দ আর চ্যালেঞ্জে টিক, পরের দিনের বোতাম'],
    ['setup-computer', 'প্রথমবার চালু করলে কম্পিউটার যাচাই', 'প্রথমবার চালু করলে – কম্পিউটার যাচাই করে কোন মডেল উপযুক্ত তা বলে দেয়'],
    ['setup-brain', 'AI মডেল বেছে নেওয়ার স্ক্রিন', 'সোফিয়ার "মস্তিষ্ক" বেছে নিন – নিজের কম্পিউটারে, API কী, বা Claude/Codex'],
  ];
  return (
    <section id="screens" className="section">
      <div className="wrap">
        <span className="kicker">স্ক্রিনশট</span>
        <h2 className="h2">দেখুন সোফিয়া কেমন</h2>
        <p className="lead mt-4">সব ছবি আসল অ্যাপ থেকে নেওয়া।</p>
        <div className="mt-7 grid gap-5.5 sm:grid-cols-2">
          {shots.map(([name, alt, caption]) => (
            <figure key={name} className="m-0">
              <a href={`/images/${name}.jpg`} className="block no-underline">
                <img className="shot" src={`/images/${name}.jpg`} alt={alt} loading="lazy" width="1512" height="740" />
              </a>
              <figcaption className="mt-2.5 font-semibold text-zinc-600 dark:text-zinc-400">{caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Install() {
  const requirements = [
    ['পুরনো বা ছোট কম্পিউটার (৪–৮ GB RAM)', 'Gemma 3 1B, অথবা ক্লাউড API কী', 'প্রায় ০.৮ GB'],
    ['সাধারণ ল্যাপটপ (৮–১৬ GB RAM)', 'Gemma 3 4B', 'প্রায় ৩.৩ GB'],
    ['শক্তিশালী কম্পিউটার (Apple Silicon ১৬ GB+ বা গ্রাফিক্স কার্ড)', 'Gemma 3 12B (সবচেয়ে ভালো ভারসাম্য)', 'প্রায় ৮ GB'],
    ['খুব শক্তিশালী (৩২ GB+ / ২০ GB+ গ্রাফিক্স মেমোরি)', 'Gemma 3 27B (সর্বোচ্চ মান)', 'প্রায় ১৭ GB'],
  ];
  const steps = [
    <>
      <p><a href="https://nodejs.org" rel="noopener">Node.js</a> (সংস্করণ ২২.৫ বা নতুন) আর <a href="https://git-scm.com" rel="noopener">Git</a> ইনস্টল করুন।</p>
    </>,
    <>
      <pre className="code-block"><code>{`git clone https://github.com/raselupm/english-speaking-ai.git
cd english-speaking-ai`}</code></pre>
    </>,
    <>
      <p className="text-zinc-600 dark:text-zinc-400">প্যাকেজ, ৩D শিক্ষক আর কণ্ঠ ডাউনলোড হবে। বড় AI মডেল প্রজেক্টে রাখা হয় না – প্রথমবার একবারই নামে।</p>
      <pre className="code-block"><code>npm run setup</code></pre>
    </>,
    <>
      <pre className="code-block"><code>npm start</code></pre>
      <p className="mt-2.5">তারপর Chrome বা Edge-এ খুলুন: <code>http://localhost:3000</code></p>
    </>,
    <>
      <p className="text-zinc-600 dark:text-zinc-400">প্রথমবার খুললে সেটআপ স্ক্রিন আপনার কম্পিউটার যাচাই করে উপযুক্ত মডেল সুপারিশ করবে। আপনি বেছে নিতে পারেন:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
        <li><b className="text-zinc-900 dark:text-zinc-100">নিজের কম্পিউটারে</b> – বিনামূল্যে, ব্যক্তিগত (Ollama দিয়ে)</li>
        <li><b className="text-zinc-900 dark:text-zinc-100">ক্লাউড API কী</b> – OpenRouter, OpenAI, Groq ইত্যাদি (ছোট কম্পিউটারের জন্য ভালো)</li>
        <li><b className="text-zinc-900 dark:text-zinc-100">আগে থেকে থাকা AI সহকারী</b> – Claude Code, Codex CLI, বা নিজের কমান্ড</li>
      </ul>
      <p className="mt-2.5 text-zinc-600 dark:text-zinc-400">"Test Sophia" চাপুন, সোফিয়া হ্যালো বললে "Save" – ব্যস!</p>
    </>,
  ];
  const stepTitles = ['দরকারি সফটওয়্যার', 'সোফিয়া ডাউনলোড করুন', 'প্রথমবারের সেটআপ', 'চালু করুন', 'সোফিয়ার মস্তিষ্ক বেছে নিন'];
  const numerals = ['১', '২', '৩', '৪', '৫'];

  return (
    <section id="install" className="section">
      <div className="wrap">
        <span className="kicker">ইনস্টল</span>
        <h2 className="h2">দুইভাবে ব্যবহার করা যায়</h2>
        <div className="mt-6 grid gap-4.5 min-[860px]:grid-cols-2">
          <div className="panel p-6">
            <span className="tag border border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"><Globe className="size-4" aria-hidden="true" />অনলাইনে – Google লগইন</span>
            <h3 className="text-xl">কিছু ইনস্টল ছাড়াই অনলাইনে</h3>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">Chrome বা Edge-এ <a href={APP_URL} rel="noopener">english-speaking-ai.porashona.bd</a> খুলুন, Google অ্যাকাউন্ট দিয়ে লগইন করুন – ব্যস। অগ্রগতি সার্ভারে সংরক্ষিত থাকে, যেকোনো ডিভাইস থেকে চালিয়ে যাওয়া যায়।</p>
            <div className="mt-4">
              <MagneticButton href={APP_URL} rel="noopener" variant="solid" size="md" className="no-underline">
                অনলাইনে শুরু করুন
              </MagneticButton>
            </div>
          </div>
          <div className="panel p-6">
            <span className="tag bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"><Monitor className="size-4" aria-hidden="true" />বাসায় – নিজের কম্পিউটারে</span>
            <h3 className="text-xl">নিজের কম্পিউটারে ইনস্টল</h3>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">সবকিছু আপনার কম্পিউটারেই চলে। শিশুর কথা বাইরে যায় না, অগ্রগতি ব্রাউজারে সংরক্ষিত থাকে। লগইন লাগে না। সোর্স কোড বিনামূল্যে <a href={REPO_URL} rel="noopener">GitHub-এ</a>।</p>
          </div>
        </div>

        <h3 className="mt-10 text-xl">কোন কম্পিউটারে কেমন চলবে</h3>
        <p className="lead mt-2">প্রথমবার চালু করলে সোফিয়া নিজেই কম্পিউটার যাচাই করে সবচেয়ে উপযুক্ত AI মডেল সুপারিশ করবে।</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse overflow-hidden rounded-2xl">
            <thead>
              <tr>
                <th className="table-cell font-bold text-zinc-500 dark:text-zinc-400">কম্পিউটারের ধরন</th>
                <th className="table-cell font-bold text-zinc-500 dark:text-zinc-400">সোফিয়া যা সুপারিশ করবে</th>
                <th className="table-cell font-bold text-zinc-500 dark:text-zinc-400">ডাউনলোড</th>
              </tr>
            </thead>
            <tbody>
              {requirements.map(([kind, model, size]) => (
                <tr key={kind}>
                  <td className="table-cell">{kind}</td>
                  <td className="table-cell text-zinc-600 dark:text-zinc-400">{model}</td>
                  <td className="table-cell text-zinc-600 dark:text-zinc-400">{size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 rounded-2xl border border-zinc-300 bg-zinc-100 px-4.5 py-3.5 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
          ব্রাউজার: <b>Google Chrome বা Microsoft Edge</b> লাগবে। Brave, Firefox আর Safari-তে ভয়েস শোনার সুবিধা কাজ করে না।
        </p>

        <div className="mt-6 grid gap-4">
          {stepTitles.map((title, i) => (
            <div key={title} className="panel p-5">
              <h3 className="mb-2 flex items-center gap-3 text-xl">
                <b className="num-badge size-8.5 text-base">{numerals[i]}</b>
                {title}
              </h3>
              {steps[i]}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Privacy() {
  const items = [
    [Cpu, 'কথা কম্পিউটারেই থাকে', 'নিজের কম্পিউটারের মডেল বেছে নিলে শিশুর কথোপকথন কোথাও পাঠানো হয় না।'],
    [Lock, 'ব্যক্তিগত তথ্য চায় না', 'সোফিয়া কখনো ঠিকানা, স্কুলের নাম, ফোন নম্বর বা ছবি চায় না। অনুপযুক্ত বিষয় এলে নরমভাবে অন্য বিষয়ে নিয়ে যায়।'],
    [SlidersHorizontal, 'অগ্রগতি আপনার নিয়ন্ত্রণে', 'বাসার সংস্করণে অগ্রগতি শুধু ব্রাউজারে থাকে। "Clear my progress" দিয়ে দুইবার নিশ্চিত করে মুছে ফেলা যায়।'],
    [Info, 'স্পষ্ট করে জানানো', 'ক্লাউড API বেছে নিলে কথোপকথন সেই প্রতিষ্ঠানে যায় – সেটআপ স্ক্রিনেই তা লেখা থাকে। Chrome-এর ভয়েস শোনার জন্য অডিও Google-এ যায়।'],
  ];
  return (
    <section id="privacy" className="section">
      <div className="wrap">
        <span className="kicker">গোপনীয়তা ও নিরাপত্তা</span>
        <h2 className="h2">শিশুর নিরাপত্তা সবার আগে</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {items.map(([Icon, title, text]) => (
            <div key={title} className="panel p-5">
              <div className="icon-box mb-3 size-10 rounded-xl">
                <Icon className="size-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg">{title}</h3>
              <p className="mt-1.5 text-zinc-600 dark:text-zinc-400">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  const items = [
    ['সোফিয়া ব্যবহার করতে কি টাকা লাগে?', 'না। নিজের কম্পিউটারের বিনামূল্যের মডেল দিয়ে চালালে কোনো খরচ নেই। ক্লাউড API বেছে নিলে সেই প্রতিষ্ঠানের নিজস্ব খরচ থাকতে পারে।'],
    ['ইন্টারনেট ছাড়া চলবে?', 'AI মডেল আর কণ্ঠ কম্পিউটারেই চলে, কিন্তু Chrome-এর ভয়েস শোনার সুবিধার জন্য ইন্টারনেট লাগে।'],
    ['কোন বয়সের শিশুদের জন্য?', '৪ থেকে ১৬ বছর। বয়স অনুযায়ী শব্দ, বাক্যের দৈর্ঘ্য আর ভুল শোধরানোর ধরন বদলে যায়।'],
    ['ভুল উচ্চারণ বা ভুল বাক্য বললে কী হয়?', 'সোফিয়া সঠিক বাক্যটি বলে দেয় এবং হলুদ কার্ডে স্ক্রিনে রাখে। শিশু সঠিকভাবে বলার পরই পাঠ এগোয়। ছোটদের জন্য একটু ছাড় দেওয়া হয়।'],
    ['কম্পিউটার দুর্বল হলে?', 'সেটআপ স্ক্রিন নিজেই বলে দেবে কোন মডেল চলবে। খুব দুর্বল হলে ছোট মডেল (Gemma 3 1B) বা ক্লাউড API কী ব্যবহারের পরামর্শ দেবে।'],
    ['অভিভাবক কি অগ্রগতি দেখতে পারবেন?', '৩০ দিনের পরিকল্পনায় সম্পূর্ণ হওয়া দিনগুলো তারকা চিহ্নসহ দেখা যায়। অনলাইন সংস্করণে Google লগইন দিয়ে যেকোনো ডিভাইস থেকে দেখা যাবে।'],
  ];
  return (
    <section id="faq" className="section">
      <div className="wrap">
        <span className="kicker">প্রশ্নোত্তর</span>
        <h2 className="h2">সাধারণ প্রশ্ন</h2>
        <div className="mt-6">
          {items.map(([q, a]) => (
            <details key={q} className="panel group mt-3 px-5 py-4 first:mt-0">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-lg font-bold">
                {q}
                <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-2.5 text-zinc-600 dark:text-zinc-400">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Cta() {
  return (
    <section className="section pt-0">
      <div className="wrap">
        <div className="panel mt-2.5 px-6 py-12 text-center">
          <BlurText as="h2" by="word" trigger="inView" className="h2 font-extrabold" text="আজই শুরু করুন" />
          <p className="lead mx-auto mt-3 mb-5.5">প্রতিদিন মাত্র কয়েক মিনিট কথা বলে, ৩০ দিনে আত্মবিশ্বাসের সাথে ইংরেজি বলা।</p>
          <div className="flex flex-wrap justify-center gap-3">
            <MagneticButton href={APP_URL} rel="noopener" variant="solid" size="lg" className="no-underline">
              অনলাইনে শুরু করুন
            </MagneticButton>
            <MagneticButton href={REPO_URL} rel="noopener" variant="outline" size="lg" className="no-underline">
              GitHub-এ সোর্স কোড
            </MagneticButton>
          </div>
        </div>
      </div>
    </section>
  );
}
