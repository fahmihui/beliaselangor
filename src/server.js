const { openDb } = require('./db');
const { createApp } = require('./app');
const { ensureAdmin } = require('./auth');

const db = openDb();
const made = ensureAdmin(db, {
  email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME,
  reset: process.env.ADMIN_PASSWORD_RESET === '1',
});
if (made === 'reset') console.log(`Admin password for ${process.env.ADMIN_EMAIL} reset to ADMIN_PASSWORD. Remove ADMIN_PASSWORD_RESET now.`);
else if (made) console.log(`Created admin account ${process.env.ADMIN_EMAIL}`);
const toppedUp = require('./referral').payMissing(db);
if (toppedUp) console.log(`[perkenalan] paid ${toppedUp} introductions that had no points yet`);
const cleaned = require('./members').cleanDeletedAccounts(db);
if (cleaned) console.log(`[privasi] erased leftover personal data of ${cleaned} deleted account(s)`);
const notify = require('./notify');
const buletin = require('./newsletter');
// Buletin Bulanan queue: sends within the sua@ mailbox's daily limit, every 10 minutes.
const dailyLimit = Number(process.env.NEWSLETTER_DAILY_LIMIT) || 90;
const newsOpts = { send: notify.sendNewsletterEmail, base: process.env.BASE_URL || 'https://ahli.beliaselangor.com', dailyLimit };
let kick = () => {};
if (notify.newsletterConfigured()) {
  buletin.startWorker(db, newsOpts);
  kick = () => setTimeout(() => buletin.sendBatch(db, newsOpts).catch((e) => console.error('[buletin] send failed', e)), 1000);
}
const newsletterMailer = { configured: notify.newsletterConfigured(), from: notify.newsletterFrom(), send: notify.sendNewsletterEmail, dailyLimit, kick };
const port = Number(process.env.PORT) || 3000;
createApp(db, { sweepMs: 2 * 60e3, newsletterMailer }).listen(port, () => console.log(`MBS platform on http://localhost:${port}`));
