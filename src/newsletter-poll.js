// The poll in a Buletin Bulanan issue, read from its saved sections. Kept apart
// from newsletter.js so members.js can use it without loading the newsletter.
const MAX_OPTIONS = 4;

// { question, text, options }, or null without a question and two different answers.
function pollOf(opts = {}) {
  const question = String(opts.pollQuestion || '').trim();
  const lines = String(opts.pollOptions || '').split('\n').map((l) => l.trim().slice(0, 80)).filter(Boolean);
  const options = [...new Set(lines)].slice(0, MAX_OPTIONS);
  return question && options.length >= 2 ? { question, text: String(opts.pollText || '').trim(), options } : null;
}

module.exports = { pollOf, MAX_OPTIONS };
