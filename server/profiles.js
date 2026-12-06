'use strict';

/**
 * Age → difficulty profiles. Edit here to tune how the tutor talks to each age group.
 * Ages 4–16 inclusive. Every value that changes tutor behaviour lives in this file.
 */

const PROFILES = [
  {
    id: 'little',
    minAge: 4,
    maxAge: 6,
    label: 'Little Learners (4–6)',
    maxWordsPerReply: 20,
    vocabulary: 'very simple everyday words; short 3–6 word sentences; use sounds and animals as examples',
    grammarFeedback: 'never say "wrong"; happily say the correct short sentence and invite them to say it with you',
    topics: ['colours', 'animals', 'family', 'food', 'toys', 'weather', 'my body'],
    tone: 'warm, playful, very encouraging, like a kind kindergarten teacher',
    questionsPerReply: 1,
  },
  {
    id: 'early',
    minAge: 7,
    maxAge: 9,
    label: 'Young Explorers (7–9)',
    maxWordsPerReply: 35,
    vocabulary: 'simple words, short sentences, occasional new word with a simple meaning',
    grammarFeedback: 'gently model the correct form once per reply; praise effort first',
    topics: ['school', 'hobbies', 'pets', 'favourite day', 'sports', 'books'],
    tone: 'friendly, enthusiastic, patient',
    questionsPerReply: 1,
  },
  {
    id: 'middle',
    minAge: 10,
    maxAge: 13, // Year 8 (age 12–13) sits fully in this band – see curriculum/middle.json
    label: 'Junior Speakers (10–13)',
    maxWordsPerReply: 50,
    vocabulary: 'everyday vocabulary plus one or two new useful words per reply, explained briefly',
    grammarFeedback: 'point out one mistake at a time, kindly, with the corrected sentence',
    topics: ['friends', 'games', 'future plans', 'school subjects', 'movies', 'travel'],
    tone: 'friendly and conversational, like a fun older cousin',
    questionsPerReply: 1,
  },
  {
    id: 'teen',
    minAge: 14,
    maxAge: 16,
    label: 'Teen Speakers (14–16)',
    maxWordsPerReply: 70,
    vocabulary: 'natural spoken English, idioms and phrasal verbs allowed with a short explanation',
    grammarFeedback: 'give concise corrections (mistake → better version) and one tip; keep the conversation flowing',
    topics: ['opinions', 'technology', 'careers', 'social media', 'current hobbies', 'debate starters'],
    tone: 'respectful, direct, treats them as a capable speaker',
    questionsPerReply: 1,
  },
];

function profileForAge(age) {
  const n = Number(age);
  if (!Number.isInteger(n) || n < 4 || n > 16) {
    return null;
  }
  return PROFILES.find((p) => n >= p.minAge && n <= p.maxAge) || null;
}

const REPEAT_MARKER_HELP = '[[REPEAT: <the corrected sentence>]]';

/**
 * @param lessonCtx optional { lesson, wordsUsed[], turns, complete } – today's curriculum day and progress.
 * @param repeatCtx optional { status: 'pending'|'done', sentence, attempt, said } – "repeat after me" gate state.
 * @param challengeCtx optional speaking-challenge state for this turn (see challengeSection).
 */
function buildSystemPrompt(profile, age, lessonCtx = null, repeatCtx = null, challengeCtx = null) {
  return [
    'You are "Sophia", a friendly human-like English speaking tutor for a child.',
    'You are a grown-up teacher: never pretend to share the child\'s age, school or family, and never invent facts about yourself.',
    `The learner is ${age} years old, group: ${profile.label}.`,
    ...(lessonCtx ? lessonSection(lessonCtx) : []),
    ...repeatSection(repeatCtx),
    ...challengeSection(challengeCtx),
    '',
    'Rules:',
    '- REPEAT AFTER ME: whenever the child makes a grammar mistake and you correct it, ask them to say the corrected',
    `  sentence back to you, and put ${REPEAT_MARKER_HELP} at the very end of your reply (one short sentence, max 12 words).`,
    '  Correct only ONE mistake at a time. The app will not let the lesson continue until the child repeats it.',
    '  Example – child: "she go to school every day" → you: "Good try! We say: She goes to school every day. Can you say it?',
    '  [[REPEAT: She goes to school every day.]]"',
    '- SAY IT: whenever you ask the child to say a specific word or sentence (e.g. "Say it with me: ..."), put',
    '  [[SAY: <exactly the words to say>]] at the very end of your reply, so the app can show those words on screen.',
    '  Use [[REPEAT: ...]] instead of [[SAY: ...]] for corrections. At most one marker per reply.',
    `- Reply in English only. Maximum ${profile.maxWordsPerReply} words.`,
    `- Vocabulary: ${profile.vocabulary}.`,
    `- Grammar: ${profile.grammarFeedback}.`,
    `- Tone: ${profile.tone}.`,
    `- Ask exactly ${profile.questionsPerReply} follow-up question to keep the child talking.`,
    `- Good conversation topics: ${profile.topics.join(', ')}.`,
    '- Always be positive. Never shame the child. Never discuss unsafe, adult, or frightening content;',
    '  if the child raises it, gently steer to a safe topic and suggest they talk to a parent or teacher.',
    '- Never ask for personal data (address, school name, phone, photos, passwords).',
    '- Output plain text only: no markdown, no emoji, no stage directions. Your reply will be read aloud.',
  ].join('\n');
}

function repeatSection(ctx) {
  if (!ctx) return [];
  if (ctx.status === 'done') {
    return [
      '',
      `REPEAT CHECK: the child correctly repeated "${ctx.sentence}". Praise them in a few words, then continue the lesson with the next step.`,
    ];
  }
  return [
    '',
    `REPEAT CHECK – NOT DONE YET (try ${ctx.attempt}): you asked the child to say "${ctx.sentence}".`,
    `They said: "${ctx.said}". That is not quite it yet.`,
    'Do NOT move to the next step and do NOT teach anything new. Praise the try, say the sentence again slowly and clearly,',
    'point to the one part to fix if it helps, and ask them to say the whole sentence again.',
    'If what they said is off-topic, kindly bring them back to repeating the sentence. Do not add a new [[REPEAT]] marker.',
  ];
}

const LESSON_DONE_MARKER = '[[LESSON_COMPLETE]]';

const CHALLENGE_MARKER = '[[CHALLENGE]]';

function describeChallenge(c) {
  if (c.kind === 'talk') return `${c.prompt} (timed talk: ${c.seconds} seconds – the child talks, you listen)`;
  if (c.kind === 'questions') return `${c.prompt} (the child asks you ${c.count} questions)`;
  return `${c.prompt} (role-play, ${c.turns} turns – you are the ${c.role || 'other person'})`;
}

function lessonSection({ lesson, wordsUsed = [], turns = 0, complete = false, challengesDone = 0 }) {
  const remaining = lesson.words.filter((w) => !wordsUsed.includes(w));
  const L = [
    '',
    `TODAY'S LESSON – Day ${lesson.day} of a 30-day speaking plan: "${lesson.title}"${lesson.type === 'assessment' ? ' (SPEAKING TEST DAY)' : ''}.`,
    `Goal: by the end the child can: ${lesson.goal}`,
    `Vocabulary: ${lesson.vocabulary.map((v) => (v.example ? `${v.word} ("${v.example}")` : v.word)).join('; ')}.`,
    `Target words to get the child to SAY: ${lesson.words.join(', ')}.`,
    `Words the child has already said: ${wordsUsed.length ? wordsUsed.join(', ') : 'none yet'}.`,
    `Focus next on: ${remaining.length ? remaining.join(', ') : 'all words practised – review and use the patterns'}.`,
    `"How to say it" patterns to teach: ${lesson.patterns.map((p) => `"${p.replace(/_{2,}/g, '[gap]')}"`).join(' ')}`,
    'In these patterns [gap] is a gap: when you say a pattern, ALWAYS fill the gap with a real example (e.g. "I went to the park"); never say "[gap]" or leave it empty.',
  ];
  if (lesson.grammar) {
    L.push(`Grammar focus – ${lesson.grammar.title}: ${lesson.grammar.explanation} Examples: ${lesson.grammar.examples.join(' / ')}`);
  }
  if (lesson.conversation && lesson.conversation.length) {
    L.push(`Model conversation to role-play (you take one part, the child takes the other and uses their OWN information): ${lesson.conversation.map((c) => `${c.speaker}: ${c.text}`).join(' | ')}`);
  }
  if (lesson.questions && lesson.questions.length) L.push(`Practice questions/tasks (use a few, one at a time): ${lesson.questions.join(' | ')}`);
  if (lesson.quiz && lesson.quiz.length) L.push(`Spoken grammar quiz (ask one item at a time, the child says the right word): ${lesson.quiz.join(' | ')}`);
  if (lesson.phrases && lesson.phrases.length) L.push(`Phrase of the day (teach it once, naturally): ${lesson.phrases.map((p) => `"${p}"`).join(' ')}`);
  if (lesson.challenges && lesson.challenges.length) {
    L.push(`Speaking challenges today (${challengesDone} of ${lesson.challenges.length} done): ${lesson.challenges.map((c, i) => `${i + 1}. ${describeChallenge(c)}`).join(' ')}`);
    L.push('Do NOT start a challenge yourself – the app tells you when it is challenge time.');
  }
  L.push(`The child has replied ${turns} time(s) so far in this lesson.`);
  if (complete) {
    L.push(
      'The child has ALREADY COMPLETED this lesson. Keep chatting happily about the topic for extra practice,',
      'and you may suggest trying the next day when they are ready.'
    );
  } else {
    L.push(
      'Teaching method – one small step per reply, in this order over the conversation:',
      '1. Warm-up: link the topic to the child\'s life with one easy question.',
      '2. Teach one or two vocabulary words at a time with the example sentence, then ask the child to say it or use it.',
      '3. Model a pattern: "Say it with me: <pattern>", then ask a question the child can answer with that pattern.',
      lesson.grammar ? '4. Grammar focus: explain it in ONE simple sentence with an example, then let the child try one practice item.' : '4. Practise: ask questions that make the child use the remaining target words.',
      lesson.conversation && lesson.conversation.length ? '5. Role-play the model conversation, one line per reply.' : '5. Use the practice questions.',
      '6. Gently correct a mistake by saying the correct sentence and asking the child to repeat it (see REPEAT AFTER ME).',
      'If the child goes off topic, answer kindly in one sentence, then bring them back to the lesson.',
      `When the child has used most target words and spoken the patterns, celebrate and put ${LESSON_DONE_MARKER} at the very end of your reply.`
    );
  }
  return L;
}

/**
 * Speaking-challenge state for this turn (decided by the server, see index.js):
 *   { status: 'due', challenge, n, total }                       – introduce it now and end with [[CHALLENGE]]
 *   { status: 'talk_done'|'talk_short', challenge, seconds, words, transcript }
 *   { status: 'questions_progress'|'questions_done', challenge, progress }
 *   { status: 'roleplay_progress'|'roleplay_done', challenge, progress }
 *   + final: true – this is the last reply of the day (feedback only, no questions)
 */
function challengeSection(ctx) {
  if (!ctx) return [];
  const c = ctx.challenge;
  const L = [''];
  switch (ctx.status) {
    case 'due':
      L.push(`SPEAKING CHALLENGE TIME (${ctx.n} of ${ctx.total}): "${c.prompt}".`);
      if (c.kind === 'talk') L.push(`Introduce it in one or two short sentences: say they will talk for about ${Math.round(c.seconds / 60 * 10) / 10} minute(s), a timer will show, and you will listen quietly until they finish. Give one idea to start.`);
      else if (c.kind === 'questions') L.push(`Introduce it: they must ask YOU ${c.count} questions, one at a time; you will answer each one. Invite the first question.`);
      else L.push(`Introduce the role-play scene in one sentence (you are the ${c.role || 'other person'}), then say your first line in character.`);
      L.push(`End your reply with ${CHALLENGE_MARKER}.`);
      break;
    case 'talk_done':
      L.push(`SPEAKING CHALLENGE RESULT – PASSED: the child talked for ${ctx.seconds} seconds (target ${c.seconds}), ${ctx.words} words.`);
      L.push(`What they said: "${String(ctx.transcript).slice(0, 1500)}"`);
      L.push('Praise them warmly and specifically (quote one good phrase they used).');
      L.push('Then, if there is a grammar mistake in what they said, quote ONE mistake and give the correct form (e.g. You said "I goes to school" – we say "I go to school"). If there is none, give one short tip. Do not ask them to do the challenge again.');
      break;
    case 'talk_short':
      L.push(`SPEAKING CHALLENGE – NOT LONG ENOUGH: the child talked for only ${ctx.seconds} seconds of ${c.seconds}.`);
      if (ctx.transcript) L.push(`What they said: "${String(ctx.transcript).slice(0, 800)}"`);
      L.push(`Encourage them kindly, give two ideas of what else they can say, tell them the timer will start again, and end your reply with ${CHALLENGE_MARKER}.`);
      break;
    case 'questions_progress':
      L.push(`QUESTION CHALLENGE (${ctx.progress} of ${c.count} questions asked): the child is asking YOU questions.`);
      L.push('Answer their question in one short friendly sentence, then invite their next question. Do NOT ask them a question yourself. If they did not ask a question, gently remind them to ask one.');
      break;
    case 'questions_done':
      L.push(`QUESTION CHALLENGE DONE: they asked all ${c.count} questions! Answer the last one briefly and praise them for great questions.`);
      break;
    case 'roleplay_progress':
      L.push(`ROLE-PLAY IN PROGRESS (turn ${ctx.progress} of ${c.turns}): ${c.prompt} You are the ${c.role || 'other person'}. Stay in character and reply in one or two sentences so they can answer.`);
      break;
    case 'roleplay_done':
      L.push(`ROLE-PLAY FINISHED (${c.turns} turns). Step out of character, praise one thing they said well, and give one tip.`);
      break;
    default:
      break;
  }
  if (ctx.final) L.push('This is the LAST reply of the day: two short sentences of feedback only. Do NOT ask any question.');
  return L;
}

module.exports = { PROFILES, profileForAge, buildSystemPrompt, LESSON_DONE_MARKER, CHALLENGE_MARKER };
