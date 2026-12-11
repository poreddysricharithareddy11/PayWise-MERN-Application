// Sends email through Brevo's HTTP API (https://www.brevo.com, free plan: 300 emails a day).
// An HTTP API is used rather than SMTP because hosts such as Render's free plan block SMTP ports.
//
// Set on the server:
//   BREVO_API_KEY  the API key from Brevo (SMTP & API > API keys)
//   MAIL_FROM      a sender address you have verified in Brevo (Senders, domains & dedicated IPs)
//
// Without them, during local development the email is printed in the server console instead,
// so the reset link can still be tested. In production (Render) nothing is printed.
const isProduction = () => Boolean(process.env.RENDER) || process.env.NODE_ENV === 'production';

const isConfigured = () => Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

async function sendMail({ to, subject, text, html }) {
  if (isConfigured()) {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: process.env.MAIL_FROM, name: process.env.MAIL_FROM_NAME || 'PayWise' },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });
    if (!response.ok) {
      throw new Error(`Email service answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    return;
  }
  if (isProduction()) {
    throw new Error('Email is not set up. Set BREVO_API_KEY and MAIL_FROM on the server.');
  }
  console.log(`\n[mail] Email is not set up, so here is the message instead.\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
}

module.exports = { sendMail, isConfigured };
