'use strict';

/**
 * 30-day speaking curriculum, one track per age band (little 4–6, early 7–9, middle 10–13, teen 14–16).
 *
 * TWO SOURCES (see docs/CURRICULUM.md):
 *   1. curriculum/<band>.json – full workbook-style tracks (preferred; e.g. middle.json = the Year 8 workbook).
 *   2. The built-in LESSONS/REVIEWS below – compact legacy data, converted to the same rich format at load time.
 *
 * Rich day format: { day, week, title, type: lesson|assessment|review, objective, vocabulary:[{word, example}],
 *   sentences[], grammar?{title, explanation, examples[]}, conversation?[{speaker, text}], questions?[], quiz?[],
 *   selfCheck?[], challenges:[{kind:'talk', prompt, seconds} | {kind:'questions', prompt, count} | {kind:'roleplay', prompt, turns, role}] }
 * plus derived: targetWords (= vocabulary words), wordsNeeded, phrases (phrase of the day), bonusWords.
 *
 * (Original notes, still true for the built-in data:)
 *
 * Every day has:
 *   title      – shown to the child
 *   goal       – what the child should be able to SAY by the end
 *   words      – target vocabulary (Sophia teaches these; the server detects when the child says them)
 *   patterns   – "how to say it" sentence frames Sophia models and the child repeats/uses
 *
 * Weeks: 1 All about me · 2 My daily life · 3 Out and about · 4 Express yourself · 29–30 Fluency finale.
 * Review days (7, 14, 21, 29, 30) pull words from earlier days automatically (see buildTrack).
 *
 * Progress is NOT stored here: it lives in the browser's localStorage (owner requirement – no external DB).
 * The client sends { day, wordsUsed, turns } with each chat turn; the server only evaluates it.
 */

const L = (title, goal, bands) => ({ title, goal, bands });

// Day → { little, early, middle, teen } each [words[], patterns[]]
const LESSONS = {
  1: L('Hello!', 'Greet someone and say your name.', {
    little: [['hello', 'hi', 'bye', 'name', 'friend'], ['Hello! My name is ___.', 'Bye bye, friend!']],
    early: [['hello', 'good morning', 'name', 'nice to meet you', 'friend', 'goodbye'], ['My name is ___.', 'Nice to meet you!']],
    middle: [['introduce', 'nickname', 'from', 'nice to meet you', 'classmate', 'pleasure'], ["Hi, I'm ___. I'm from ___.", 'Nice to meet you too.']],
    teen: [['introduce', 'originally', 'pleased to meet you', 'background', 'hang out', 'what about you'], ["I'm originally from ___.", 'What about you?']],
  }),
  2: L('Numbers and my age', 'Say how old you are and count.', {
    little: [['one', 'two', 'three', 'four', 'five', 'old'], ['I am ___ years old.', 'One, two, three!']],
    early: [['ten', 'twelve', 'fifteen', 'twenty', 'birthday', 'years old'], ['I am ___ years old.', 'My birthday is in ___.']],
    middle: [['birthday', 'month', 'celebrate', 'older', 'younger', 'thirty'], ['My birthday is on ___.', "I'm ___ years older than ___."]],
    teen: [['turn', 'celebrate', 'milestone', 'grown up', 'generation', 'when I was younger'], ["I'm turning ___ next ___.", 'When I was younger, ___.']],
  }),
  3: L('My family', 'Talk about the people in your family.', {
    little: [['mom', 'dad', 'baby', 'sister', 'brother', 'love'], ['This is my ___.', 'I love my ___.']],
    early: [['mother', 'father', 'sister', 'brother', 'grandma', 'grandpa', 'family'], ['I have ___ sisters.', 'My ___ is kind.']],
    middle: [['parents', 'cousin', 'aunt', 'uncle', 'only child', 'get along'], ['There are ___ people in my family.', 'I get along with ___.']],
    teen: [['relatives', 'siblings', 'close to', 'take after', 'raised', 'household'], ['I take after my ___.', "I'm really close to ___."]],
  }),
  4: L('How I feel', 'Say how you feel and why.', {
    little: [['happy', 'sad', 'angry', 'tired', 'hungry', 'scared'], ['I am ___.', 'Are you happy?']],
    early: [['happy', 'sad', 'excited', 'tired', 'bored', 'worried', 'because'], ['I feel ___ because ___.']],
    middle: [['nervous', 'proud', 'confused', 'frustrated', 'relaxed', 'embarrassed'], ['I felt ___ when ___.', 'That makes me feel ___.']],
    teen: [['overwhelmed', 'stressed out', 'motivated', 'anxious', 'relieved', 'cope'], ["I've been feeling ___ lately.", 'What helps me cope is ___.']],
  }),
  5: L('Colours and describing things', 'Describe what something looks like.', {
    little: [['red', 'blue', 'yellow', 'green', 'big', 'small'], ['It is ___.', 'I see a big ___.']],
    early: [['circle', 'square', 'round', 'long', 'short', 'colour'], ['The ___ is ___.', 'It is big and ___.']],
    middle: [['describe', 'shiny', 'soft', 'heavy', 'light', 'pattern'], ['It looks ___.', "It's made of ___."]],
    teen: [['texture', 'vibrant', 'minimal', 'aesthetic', 'stand out', 'kind of'], ["It's kind of ___.", 'What stands out is ___.']],
  }),
  6: L('Food I like', 'Say what food you like and do not like.', {
    little: [['apple', 'banana', 'milk', 'rice', 'cake', 'yummy'], ['I like ___.', "I don't like ___."]],
    early: [['breakfast', 'lunch', 'dinner', 'vegetables', 'fruit', 'delicious', 'favourite'], ['For breakfast I eat ___.', 'My favourite food is ___.']],
    middle: [['healthy', 'spicy', 'sweet', 'recipe', 'ingredient', 'taste'], ['I prefer ___ to ___.', 'It tastes ___.']],
    teen: [['cuisine', 'flavour', 'craving', 'home-cooked', 'picky eater', 'recommend'], ["I'm craving ___.", "I'd recommend ___ because ___."]],
  }),
  8: L('My morning', 'Describe your morning routine in order.', {
    little: [['wake up', 'wash', 'brush', 'teeth', 'eat', 'dress'], ['I wake up.', 'I brush my teeth.']],
    early: [['wake up', 'get up', 'shower', 'get dressed', 'breakfast', 'every day'], ['Every morning I ___.', 'First I ___, then I ___.']],
    middle: [['routine', 'usually', 'always', 'sometimes', 'never', 'alarm'], ['I usually ___ at ___.', 'I never ___.']],
    teen: [['routine', 'snooze', 'rush', 'productive', 'habit', 'tend to'], ['I tend to ___.', 'My routine is pretty ___.']],
  }),
  9: L('At school', 'Talk about your school and subjects.', {
    little: [['school', 'teacher', 'book', 'pencil', 'bag', 'play'], ['I have a ___.', 'My teacher is nice.']],
    early: [['classroom', 'teacher', 'subject', 'maths', 'reading', 'homework'], ['My favourite subject is ___.', 'At school I ___.']],
    middle: [['science', 'history', 'timetable', 'test', 'project', 'difficult'], ["I'm good at ___.", 'I find ___ difficult because ___.']],
    teen: [['exams', 'assignment', 'deadline', 'struggle with', 'into', 'at the moment'], ["I'm struggling with ___.", "I'm really into ___ at the moment."]],
  }),
  10: L('My home', 'Describe your home and your room.', {
    little: [['house', 'bed', 'door', 'kitchen', 'room', 'toy'], ['This is my ___.', 'My bed is ___.']],
    early: [['bedroom', 'kitchen', 'bathroom', 'living room', 'garden', 'sofa'], ['There is a ___ in my ___.']],
    middle: [['apartment', 'neighbourhood', 'furniture', 'cosy', 'share', 'quiet'], ['I live in a ___.', 'There are ___ in my room.']],
    teen: [['neighbourhood', 'space', 'decorate', 'cosy', 'ideal', 'area'], ['My ideal room would have ___.', 'What I like about my area is ___.']],
  }),
  11: L('Games and hobbies', 'Talk about what you do for fun.', {
    little: [['ball', 'doll', 'car', 'blocks', 'game', 'fun'], ['I play with my ___.', 'It is fun!']],
    early: [['hobby', 'draw', 'read', 'ride a bike', 'swim', 'after school'], ['I like to ___.', 'After school I ___.']],
    middle: [['hobby', 'collect', 'practice', 'team', 'video games', 'free time'], ['In my free time, I ___.', "I've been ___ for ___ years."]],
    teen: [['passionate', 'get into', 'skill', 'improve', 'spare time', 'hobby'], ['I got into ___ when ___.', "I'm trying to improve my ___."]],
  }),
  12: L('Animals', 'Name animals and say what they can do.', {
    little: [['cat', 'dog', 'fish', 'bird', 'cow', 'duck'], ['A ___ says ___.', 'I see a ___.']],
    early: [['pet', 'lion', 'elephant', 'monkey', 'rabbit', 'zoo'], ['A ___ can ___.', 'I have a pet ___.']],
    middle: [['wild', 'habitat', 'endangered', 'fur', 'feathers', 'protect'], ['___ live in ___.', '___ are bigger than ___.']],
    teen: [['wildlife', 'species', 'extinct', 'conservation', 'domestic', 'in my opinion'], ['In my opinion, zoos ___.', "It's important to protect ___ because ___."]],
  }),
  13: L('Weather and seasons', 'Say what the weather is like.', {
    little: [['sun', 'rain', 'hot', 'cold', 'wind', 'snow'], ['It is ___.', 'I like the sun.']],
    early: [['sunny', 'rainy', 'cloudy', 'windy', 'summer', 'winter', 'umbrella'], ['Today it is ___.', 'In summer I ___.']],
    middle: [['season', 'temperature', 'forecast', 'freezing', 'storm', 'degrees'], ["It's going to be ___.", 'My favourite season is ___ because ___.']],
    teen: [['climate', 'humid', 'heatwave', 'mood', 'would rather', 'forecast'], ["I'd rather ___ than ___.", 'The weather affects my mood when ___.']],
  }),
  15: L('Clothes', 'Say what you are wearing.', {
    little: [['shirt', 'shoes', 'hat', 'socks', 'dress', 'wear'], ['I wear ___.', 'My hat is ___.']],
    early: [['jacket', 'trousers', 't-shirt', 'skirt', 'boots', 'put on'], ['Today I am wearing ___.', 'I put on my ___.']],
    middle: [['uniform', 'comfortable', 'fashion', 'size', 'try on', 'match'], ['I usually wear ___.', 'This ___ matches my ___.']],
    teen: [['style', 'outfit', 'trend', 'brand', 'casual', 'formal'], ['My style is pretty ___.', "I'd never wear ___."]],
  }),
  16: L('Places in town', 'Name places and say what you do there.', {
    little: [['park', 'shop', 'home', 'school', 'zoo', 'go'], ['I go to the ___.', "Let's go!"]],
    early: [['library', 'hospital', 'supermarket', 'playground', 'near', 'park'], ['The ___ is near my house.', 'I go to the ___ to ___.']],
    middle: [['museum', 'cinema', 'station', 'restaurant', 'next to', 'opposite'], ["There's a ___ next to ___.", 'You can ___ at the ___.']],
    teen: [['downtown', 'venue', 'crowded', 'local', 'spot', 'hang out'], ['My favourite spot is ___.', "There's not much to do except ___."]],
  }),
  17: L('Going places', 'Say how you travel.', {
    little: [['car', 'bus', 'train', 'bike', 'walk', 'fast'], ['I go by ___.', 'The bus is big.']],
    early: [['plane', 'ticket', 'slow', 'faster', 'train', 'by bus'], ['I go to school by ___.', 'The ___ is faster than the ___.']],
    middle: [['journey', 'traffic', 'platform', 'on foot', 'ride', 'takes'], ['It takes ___ minutes to get to ___.', 'I usually go on foot.']],
    teen: [['commute', 'public transport', 'rush hour', 'convenient', 'eco-friendly', 'delay'], ['Public transport is ___ because ___.', "I'd prefer to ___."]],
  }),
  18: L('Time and days', 'Talk about days and times.', {
    little: [['today', 'morning', 'night', 'day', 'sleep', 'play'], ['In the morning I ___.', 'At night I sleep.']],
    early: [['monday', 'friday', 'weekend', "o'clock", 'tomorrow', 'today'], ['On Monday I ___.', "It's ___ o'clock."]],
    middle: [['schedule', 'appointment', 'early', 'late', 'quarter past', 'weekends'], ['On weekends I ___.', 'I have ___ at quarter past ___.']],
    teen: [['schedule', 'busy', 'free', 'reschedule', 'catch up', 'plan'], ["I'm free on ___.", 'Can we reschedule to ___?']],
  }),
  19: L('Shopping', 'Ask for things and prices politely.', {
    little: [['buy', 'money', 'want', 'please', 'thank you', 'toy'], ['Can I have ___, please?', 'Thank you!']],
    early: [['price', 'how much', 'cheap', 'expensive', 'pay', 'buy'], ['How much is ___?', 'I want to buy ___.']],
    middle: [['discount', 'receipt', 'afford', 'save', 'spend', 'bargain'], ['Can I try this on?', "I'm saving up for ___."]],
    teen: [['budget', 'worth it', 'impulse buy', 'online shopping', 'return', 'afford'], ["It's not worth it because ___.", 'I usually shop ___.']],
  }),
  20: L('Yesterday', 'Talk about what you did yesterday.', {
    little: [['played', 'ate', 'saw', 'went', 'liked', 'yesterday'], ['Yesterday I played.', 'I saw a ___.']],
    early: [['went', 'played', 'ate', 'saw', 'had', 'watched', 'yesterday'], ['Yesterday I went to ___.', 'I watched ___.']],
    middle: [['visited', 'bought', 'took', 'found', 'met', 'last weekend'], ['Last weekend I ___.', 'First ___, then ___, finally ___.']],
    teen: [['happened', 'ended up', 'turned out', 'memorable', 'at first', 'experienced'], ['It turned out that ___.', 'I ended up ___.']],
  }),
  22: L('Asking questions', 'Ask good questions to keep a chat going.', {
    little: [['what', 'where', 'who', 'can i', 'yes', 'no'], ['What is this?', 'Where is ___?']],
    early: [['what', 'where', 'who', 'when', 'why', 'how'], ['Where do you live?', 'Why do you like ___?']],
    middle: [['how often', 'how long', 'which', 'would you rather', 'wonder', 'curious'], ['How often do you ___?', 'Would you rather ___ or ___?']],
    teen: [['follow-up', 'clarify', 'what do you mean', 'how come', 'elaborate', 'curious'], ['What do you mean by ___?', 'How come ___?']],
  }),
  23: L('Likes and opinions', 'Say what you think and why.', {
    little: [['like', 'love', "don't like", 'best', 'favourite', 'fun'], ['I love ___!', "I don't like ___."]],
    early: [['love', 'hate', 'better', 'best', 'think', 'because'], ['I think ___ is fun because ___.', '___ is better than ___.']],
    middle: [['opinion', 'agree', 'disagree', 'prefer', 'reason', 'believe'], ['In my opinion, ___.', 'I agree because ___.']],
    teen: [['perspective', 'argue', 'on the other hand', 'convinced', 'overrated', 'point'], ['On the other hand, ___.', "I'd argue that ___."]],
  }),
  24: L('Describing people', 'Describe how someone looks and what they are like.', {
    little: [['tall', 'short', 'hair', 'eyes', 'smile', 'nice'], ['She has ___ hair.', 'He is tall.']],
    early: [['curly', 'glasses', 'kind', 'funny', 'friendly', 'looks like'], ['My friend has ___.', 'She is kind and ___.']],
    middle: [['personality', 'generous', 'shy', 'confident', 'appearance', 'honest'], ['He looks ___.', 'She is the kind of person who ___.']],
    teen: [['outgoing', 'reliable', 'down-to-earth', 'admire', 'role model', 'personality'], ['Someone I admire is ___ because ___.', "They're really ___."]],
  }),
  25: L('Where is it?', 'Say where things are and give simple directions.', {
    little: [['in', 'on', 'under', 'box', 'here', 'there'], ['The ball is in the box.', 'It is under the bed.']],
    early: [['left', 'right', 'straight', 'behind', 'in front of', 'between'], ['Go straight and turn ___.', "It's behind the ___."]],
    middle: [['corner', 'cross', 'turn', 'map', 'get lost', 'excuse me'], ['Turn left at the ___.', 'Excuse me, how do I get to ___?']],
    teen: [['landmark', 'nearby', 'walking distance', 'head towards', 'across from', 'directions'], ["It's within walking distance.", 'Head towards ___ and ___.']],
  }),
  26: L('Being polite', 'Ask, thank and say sorry politely.', {
    little: [['please', 'thank you', 'sorry', 'help', 'share', 'welcome'], ['Please help me.', 'Sorry!']],
    early: [['excuse me', 'could i', "you're welcome", 'borrow', 'sorry', 'please'], ['Could I borrow ___, please?', 'Excuse me, ___.']],
    middle: [['would you mind', 'request', 'offer', 'apologise', 'appreciate', 'no problem'], ['Would you mind ___?', 'I really appreciate ___.']],
    teen: [['apologise', 'misunderstanding', 'appreciate', 'politely', 'decline', 'no worries'], ["Sorry, I didn't mean to ___.", "I'd love to, but ___."]],
  }),
  27: L('Dreams and the future', 'Talk about what you want to do in the future.', {
    little: [['want', 'grow up', 'doctor', 'teacher', 'fly', 'be'], ['I want to be a ___.', 'I can fly!']],
    early: [['will', 'want to be', 'future', 'job', 'astronaut', 'someday'], ['When I grow up, I want to be ___.', 'I will ___.']],
    middle: [['career', 'goal', 'plan', 'going to', 'achieve', 'ambition'], ["I'm going to ___.", 'My goal is to ___.']],
    teen: [['ambition', 'pursue', 'aspire', 'long-term', 'realistic', 'passion'], ["I'd love to pursue ___.", 'In five years, I hope ___.']],
  }),
  28: L('Telling a story', 'Tell a short story with a beginning, middle and end.', {
    little: [['once', 'big', 'little', 'then', 'happy', 'the end'], ['Once there was a ___.', 'The end!']],
    early: [['once upon a time', 'then', 'after that', 'suddenly', 'finally', 'happy'], ['Once upon a time, ___.', 'Suddenly, ___.']],
    middle: [['beginning', 'character', 'problem', 'suddenly', 'in the end', 'adventure'], ['The main character is ___.', 'In the end, ___.']],
    teen: [['plot', 'twist', 'climax', 'ending', 'gripping', 'narrator'], ['The plot is about ___.', "What I didn't expect was ___."]],
  }),
};

const REVIEWS = {
  7: { title: 'Review: All about me', goal: 'Tell Sophia three things about yourself.', from: [1, 6], patterns: ['My name is ___. I am ___. I like ___.'] },
  14: { title: 'Review: My day', goal: 'Describe a whole day, from morning to night.', from: [8, 13], patterns: ['In the morning I ___. After school I ___.'] },
  21: { title: 'Review: A fun day out', goal: 'Tell Sophia about a fun day using past words.', from: [15, 20], patterns: ['Yesterday I went to ___. I saw ___.'] },
  29: { title: 'Fluency practice', goal: 'Have a long chat using words from all four weeks.', from: [22, 28], patterns: ['I think ___ because ___.', 'What about you?'] },
  30: { title: 'Big show: talk about you!', goal: 'Talk about yourself for two minutes without stopping.', from: [1, 28], patterns: ['Let me tell you about me. ___'] },
};

const fs = require('fs');
const path = require('path');

const LEGACY_WEEKS = [
  { week: 1, title: 'All about me', days: [1, 7] },
  { week: 2, title: 'My daily life', days: [8, 14] },
  { week: 3, title: 'Out and about', days: [15, 21] },
  { week: 4, title: 'Express yourself', days: [22, 28] },
  { week: 5, title: 'Fluency finale', days: [29, 30] },
];

// Share of the day's target words the child must SAY (rounded up), and minimum turns, to complete a day.
// Every speaking challenge of the day must also be done.
const COMPLETION = {
  little: { wordsRatio: 0.5, minTurns: 4 },
  early: { wordsRatio: 0.6, minTurns: 5 },
  middle: { wordsRatio: 0.65, minTurns: 6 },
  teen: { wordsRatio: 0.65, minTurns: 6 },
};

// Default "talk" challenge length (seconds) for tracks converted from the built-in data.
const TALK_SECONDS = { little: 20, early: 40, middle: 60, teen: 90 };

// A spoken challenge counts as done at this share of the target time (speech recognition trims pauses).
const TALK_PASS_RATIO = 0.75;

const CURRICULUM_DIR = path.join(__dirname, '..', 'curriculum');

function legacyDays(bandId) {
  const days = [];
  for (let day = 1; day <= 30; day++) {
    if (LESSONS[day]) {
      const { title, goal, bands } = LESSONS[day];
      const [words, patterns] = bands[bandId];
      days.push({
        day, title, type: 'lesson', objective: goal,
        vocabulary: words.map((word) => ({ word })),
        sentences: patterns,
        challenges: [{ kind: 'talk', prompt: `Talk about "${title}" using today's new words.`, seconds: TALK_SECONDS[bandId] }],
      });
    } else {
      const r = REVIEWS[day];
      const pool = [];
      const [a, b] = r.from;
      for (let d = a; d <= b; d++) if (LESSONS[d]) pool.push(...LESSONS[d].bands[bandId][0].slice(0, day === 30 ? 1 : 2));
      const step = Math.max(1, Math.floor(pool.length / 8));
      const words = day === 30 || day === 29 ? pool.filter((_, i) => i % step === 0).slice(0, 8) : pool.slice(0, 8);
      days.push({
        day, title: r.title, type: 'review', objective: r.goal,
        vocabulary: words.map((word) => ({ word })),
        sentences: r.patterns,
        challenges: [{ kind: 'talk', prompt: r.goal, seconds: TALK_SECONDS[bandId] * 2 }],
      });
    }
  }
  return { band: bandId, title: '30-day speaking plan', level: '', objectives: [], weeks: LEGACY_WEEKS, everydaySentences: [], wordBank: [], days };
}

function loadJsonTrack(bandId) {
  const file = path.join(CURRICULUM_DIR, `${bandId}.json`);
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8')); // throws loudly on a broken file – fix the JSON
  if (!Array.isArray(data.days) || data.days.length !== 30) throw new Error(`${file}: "days" must have 30 entries`);
  return data;
}

function sliceForDay(list, day) {
  if (!list || !list.length) return [];
  return list.slice(Math.floor(((day - 1) * list.length) / 30), Math.floor((day * list.length) / 30));
}

/** Normalise a track (JSON or legacy) into the rich format the app uses. */
function normaliseTrack(bandId, raw) {
  const weeks = raw.weeks && raw.weeks.length ? raw.weeks : LEGACY_WEEKS;
  const days = raw.days.map((d, i) => {
    const day = d.day || i + 1;
    const vocabulary = (d.vocabulary || []).map((v) => (typeof v === 'string' ? { word: v } : v));
    const targetWords = d.targetWords || vocabulary.map((v) => v.word.toLowerCase());
    const challenges = (d.challenges || []).map((c) => ({ kind: c.kind || 'talk', ...c }));
    const lesson = {
      day,
      week: (weeks.find((w) => day >= w.days[0] && day <= w.days[1]) || { week: Math.ceil(day / 7) }).week,
      title: d.title,
      type: d.type || 'lesson',
      objective: d.objective || d.goal || '',
      vocabulary,
      targetWords,
      sentences: d.sentences || d.patterns || [],
      grammar: d.grammar || null,
      conversation: d.conversation || [],
      questions: d.questions || [],
      quiz: d.quiz || [],
      selfCheck: d.selfCheck || [],
      challenges,
      phrases: sliceForDay(raw.everydaySentences, day), // phrase(s) of the day
      bonusWords: sliceForDay(raw.wordBank, day),
    };
    // Back-compat aliases used by older code/tests.
    lesson.goal = lesson.objective;
    lesson.words = lesson.targetWords;
    lesson.patterns = lesson.sentences;
    lesson.review = lesson.type !== 'lesson';
    lesson.wordsNeeded = wordsNeeded(bandId, lesson);
    return lesson;
  });
  return {
    meta: {
      band: bandId,
      title: raw.title || '30-day speaking plan',
      level: raw.level || '',
      objectives: raw.objectives || [],
      source: raw.source || 'built-in',
    },
    weeks,
    days,
  };
}

const TRACKS = {};
for (const id of Object.keys(COMPLETION)) {
  const json = loadJsonTrack(id);
  TRACKS[id] = normaliseTrack(id, json || legacyDays(id));
}

function getTrack(bandId) {
  return TRACKS[bandId] ? TRACKS[bandId].days : null;
}

function getTrackInfo(bandId) {
  return TRACKS[bandId] ? { ...TRACKS[bandId].meta, weeks: TRACKS[bandId].weeks } : null;
}

/** Back-compat: weeks of the first track (all built-in tracks share them). */
const WEEKS = LEGACY_WEEKS;

function getLesson(bandId, day) {
  const track = getTrack(bandId);
  const n = Number(day);
  if (!track || !Number.isInteger(n) || n < 1 || n > 30) return null;
  return track[n - 1];
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Lenient match: case-insensitive, word boundaries, simple endings (s, es, ed, d, ing), ' vs ’, hyphen vs space. */
function wordRegex(target) {
  const parts = target
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[,.!?]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => escapeRe(p).replace(/'/g, "['’]?"));
  const last = parts.pop();
  const body = [...parts, `${last}(?:s|es|ed|d|ing)?`].join('[\\s,-]+');
  return new RegExp(`(^|[^a-z'])${body}(?=$|[^a-z])`, 'i');
}

/** Which of the lesson's target words appear in what the child said. */
function detectWords(text, words) {
  const t = String(text || '').toLowerCase();
  return words.filter((w) => wordRegex(w).test(t));
}

function wordsNeeded(bandId, lesson) {
  const words = lesson.targetWords || lesson.words || [];
  if (!words.length) return 0;
  return Math.max(1, Math.ceil(words.length * COMPLETION[bandId].wordsRatio));
}

/** Does this utterance look like a question? (for "ask Sophia N questions" challenges) */
function isQuestion(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  if (t.endsWith('?')) return true;
  return /^(what|where|when|why|who|whose|which|how|do|does|did|is|are|was|were|can|could|will|would|should|have|has|may)\b/.test(t);
}

/** Has a talk challenge been met? */
function talkPassed(challenge, seconds) {
  return Number(seconds) >= challenge.seconds * TALK_PASS_RATIO;
}

/**
 * Decide completion. Deterministic so a lesson can't be "completed" by the model alone:
 * enough distinct target words said + enough turns + every speaking challenge done.
 * The model's [[LESSON_COMPLETE]] signal can replace the words rule only once turns are met and half the words were said.
 */
function evaluateProgress(bandId, lesson, { wordsUsed = [], turns = 0, modelSaysDone = false, challengesDone = 0 }) {
  const rule = COMPLETION[bandId];
  const words = lesson.targetWords || lesson.words;
  const used = words.filter((w) => wordsUsed.includes(w));
  const needed = wordsNeeded(bandId, lesson);
  const totalChallenges = (lesson.challenges || []).length;
  const challengesOk = challengesDone >= totalChallenges;
  // Finishing every speaking challenge already proves sustained speaking, so it replaces the turn minimum.
  const enoughTurns = turns >= rule.minTurns || (totalChallenges > 0 && challengesOk);
  const byWords = used.length >= needed && enoughTurns;
  const byModel = modelSaysDone && enoughTurns && used.length >= Math.ceil(needed / 2);
  return {
    complete: (byWords || byModel) && challengesOk,
    used,
    needed,
    minTurns: rule.minTurns,
    challengesDone,
    totalChallenges,
    readyForChallenge: (byWords || used.length >= Math.ceil(needed / 2)) && turns >= Math.max(2, rule.minTurns - 2),
  };
}

module.exports = {
  WEEKS, COMPLETION, TALK_PASS_RATIO, getTrack, getTrackInfo, getLesson, detectWords, evaluateProgress,
  wordRegex, wordsNeeded, isQuestion, talkPassed,
};
