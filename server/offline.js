'use strict';

/**
 * Offline tutor + lesson greetings.
 * Greetings are templated (instant, no AI wait). Offline replies are used only when the Claude
 * bridge is unavailable; they still drill the lesson's words so the child keeps learning.
 */

const PRAISE = ['Great job!', 'Well done!', 'Nice!', 'Super!', 'Awesome!'];

function offlineReply(profileId, turnIndex = 0, lesson = null, wordsUsed = []) {
  const praise = PRAISE[turnIndex % PRAISE.length];
  if (lesson) {
    const remaining = lesson.words.filter((w) => !wordsUsed.includes(w));
    if (remaining.length) {
      const word = remaining[turnIndex % remaining.length];
      return profileId === 'little'
        ? `${praise} Can you say "${word}"? Say it with me: ${word}!`
        : `${praise} Let's use a new word: "${word}". Can you make a sentence with "${word}"?`;
    }
    const pattern = lesson.patterns[turnIndex % lesson.patterns.length].replace(/___/g, 'something');
    return `${praise} Now try this: ${pattern} Your turn!`;
  }
  return `${praise} Tell me more!`;
}

function greeting(profile, age, lesson = null, { complete = false } = {}) {
  if (!lesson) {
    return profile.id === 'little'
      ? `Hi friend! I am Sophia. You are ${age}! What is your name?`
      : `Hi! I'm Sophia. Let's chat in English. What's your name?`;
  }
  const first = lesson.words.slice(0, 2).join('" and "');
  // Titles like "Hello!" already end in punctuation – don't add another full stop.
  const t = /[.!?]$/.test(lesson.title) ? lesson.title : `${lesson.title}.`;
  const again = complete ? ' You finished this one already, so let\'s practise it again!' : '';
  switch (profile.id) {
    case 'little':
      return `Hi friend! I am Sophia. Today is Day ${lesson.day}: ${t}${again} Let's learn "${first}". Are you ready?`;
    case 'early':
      return `Hello! I'm Sophia. Day ${lesson.day} is all about: ${t}${again} We will learn words like "${first}". Are you ready?`;
    case 'middle':
      return `Hi there! Welcome to Day ${lesson.day}: ${t}${again} Today's goal: ${lesson.goal} Ready to start?`;
    default:
      return `Hey! Day ${lesson.day}: ${t}${again} By the end you'll be able to ${lesson.goal.charAt(0).toLowerCase()}${lesson.goal.slice(1)} Let's go. Ready?`;
  }
}

function completionLine(profile, lesson) {
  return profile.id === 'little'
    ? `Hooray! You finished Day ${lesson.day}! You are a super star!`
    : `Congratulations! You completed Day ${lesson.day}: ${/[.!?]$/.test(lesson.title) ? lesson.title : `${lesson.title}.`} Amazing work!`;
}

function titleWithStop(lesson) {
  return /[.!?]$/.test(lesson.title) ? lesson.title : `${lesson.title}.`;
}

/** Said right after a day is completed: celebrate, point to the next day, and ask NO question. */
function nextDayInvite(profile, nextLesson) {
  if (!nextLesson) {
    return profile.id === 'little'
      ? 'You finished all thirty days! You can speak English! I am so proud of you!'
      : 'You finished all thirty days of the plan! You are a real English speaker now. I am so proud of you!';
  }
  return profile.id === 'little'
    ? `Next is Day ${nextLesson.day}: ${titleWithStop(nextLesson)} Press the Next day button when you are ready!`
    : `Next up is Day ${nextLesson.day}: ${titleWithStop(nextLesson)} Press the Next day button when you are ready to go on.`;
}

const FINISHED_NUDGES = [
  (d) => `You already finished this day! Press the Next day button to start Day ${d}.`,
  (d) => `Great talking! This day is done. Let's go to Day ${d} – press Next day.`,
  (d) => `You did it already! Day ${d} is waiting for you. Press Next day.`,
];

/** Child keeps talking after finishing the day in this session: no new teaching, just point to the next day. */
function finishedNudge(profile, nextLesson, n = 0) {
  if (!nextLesson) return 'You finished every day! Press My plan to see all your stars.';
  return FINISHED_NUDGES[n % FINISHED_NUDGES.length](nextLesson.day);
}

module.exports = { offlineReply, greeting, completionLine, nextDayInvite, finishedNudge };
