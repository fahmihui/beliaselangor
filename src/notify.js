// Outgoing messages for password reset: e-mail over SMTP (Hostinger mail) and
// WhatsApp over the WhatsApp Business Cloud API. Each channel is on only when
// its environment variables are set, so the app still runs without them.
//
// E-mail:   SMTP_USER, SMTP_PASS (the mailbox, e.g. noreply@beliaselangor.com),
//           optional SMTP_HOST (smtp.hostinger.com), SMTP_PORT (465), MAIL_FROM.
// WhatsApp: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, optional WHATSAPP_TEMPLATE
//           (an approved Authentication template, default "kod_set_semula"),
//           WHATSAPP_LANG (default "ms"), WHATSAPP_API_VERSION (default "v23.0").

function emailConfigured(env = process.env) {
  return Boolean(env.SMTP_USER && env.SMTP_PASS);
}

function whatsappConfigured(env = process.env) {
  return Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

let transport = null;
async function sendEmail({ to, subject, text, html }, env = process.env) {
  if (!emailConfigured(env)) throw new Error('E-mail is not configured');
  if (!transport) {
    const nodemailer = require('nodemailer');
    const port = Number(env.SMTP_PORT) || 465;
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST || 'smtp.hostinger.com', port, secure: port === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  const from = env.MAIL_FROM || `"Majlis Belia Negeri Selangor" <${env.SMTP_USER}>`;
  await transport.sendMail({ from, to, subject, text, html });
}

// Malaysian numbers as WhatsApp wants them: digits only, country code first.
// 012-345 6789 -> 60123456789; +60 12-345 6789 -> 60123456789.
function normalisePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  else if (d.startsWith('1') && d.length >= 9 && d.length <= 10) d = '60' + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

// Sends a one-time code with an Authentication template (body {{1}} = code,
// plus the copy-code button, which also takes the code).
async function sendWhatsAppCode({ to, code }, env = process.env) {
  if (!whatsappConfigured(env)) throw new Error('WhatsApp is not configured');
  const version = env.WHATSAPP_API_VERSION || 'v23.0';
  const r = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to, type: 'template',
      template: {
        name: env.WHATSAPP_TEMPLATE || 'kod_set_semula',
        language: { code: env.WHATSAPP_LANG || 'ms' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ],
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`WhatsApp API ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

// Buletin Bulanan goes out from the Setiausaha Agung's mailbox, kept apart
// from noreply@ so replies reach a person and the two daily limits are separate.
// NEWSLETTER_SMTP_USER, NEWSLETTER_SMTP_PASS (sua@beliaselangor.com), optional
// NEWSLETTER_FROM_NAME, NEWSLETTER_DAILY_LIMIT (default 90, Hostinger Free
// Business Email allows 100 a day per mailbox).
function newsletterConfigured(env = process.env) {
  return Boolean(env.NEWSLETTER_SMTP_USER && env.NEWSLETTER_SMTP_PASS);
}
const newsletterFrom = (env = process.env) => env.NEWSLETTER_SMTP_USER || 'sua@beliaselangor.com';

let newsTransport = null;
async function sendNewsletterEmail({ to, subject, text, html, headers }, env = process.env) {
  if (!newsletterConfigured(env)) throw new Error('Newsletter e-mail is not configured');
  if (!newsTransport) {
    const nodemailer = require('nodemailer');
    const port = Number(env.SMTP_PORT) || 465;
    newsTransport = nodemailer.createTransport({
      host: env.SMTP_HOST || 'smtp.hostinger.com', port, secure: port === 465,
      auth: { user: env.NEWSLETTER_SMTP_USER, pass: env.NEWSLETTER_SMTP_PASS },
    });
  }
  const from = `"${env.NEWSLETTER_FROM_NAME || 'Setiausaha Agung MBS'}" <${env.NEWSLETTER_SMTP_USER}>`;
  await newsTransport.sendMail({ from, to, subject, text, html, headers });
}

module.exports = { newsletterConfigured, newsletterFrom, sendNewsletterEmail, emailConfigured, whatsappConfigured, sendEmail, sendWhatsAppCode, normalisePhone };
