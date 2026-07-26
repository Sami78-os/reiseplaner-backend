// server.js
require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const rateLimit = require('express-rate-limit');
const sgMail = require('@sendgrid/mail');

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SENDGRID_API_KEY) {
  console.warn('WARN: SENDGRID_API_KEY not set. Emails will fail until configured.');
} else {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

app.use(bodyParser.json({ limit: '512kb' }));
app.use(rateLimit({ windowMs: 60 * 1000, max: 30 }));

app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/api/send-offer', async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || !payload.to || !payload.details || !payload.details.destination) {
      return res.status(400).json({ error: 'Missing required fields: to, details.destination' });
    }

    const html = buildHtml(payload);

    if (!process.env.SENDGRID_API_KEY) {
      return res.status(500).json({ error: 'SendGrid not configured on server' });
    }

    const msg = {
      to: payload.to,
      from: process.env.FROM_EMAIL,
      subject: payload.subject || 'Reiseplan Anfrage',
      html,
    };

    await sgMail.send(msg);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Send error:', err?.response?.body || err.message || err);
    return res.status(500).json({ error: 'send_failed', detail: err?.message || String(err) });
  }
});

function buildHtml(payload) {
  const d = payload.details || {};
  let s = `<h2>Reiseanfrage</h2>`;
  s += `<p><strong>Ziel:</strong> ${escape(d.destination)}</p>`;
  s += `<p><strong>Zeitraum:</strong> ${escape(d.startDate||'')} – ${escape(d.endDate||'')}</p>`;
  s += `<h3>Details</h3><ul>`;
  for (const k of Object.keys(d)) {
    const v = d[k];
    if (Array.isArray(v)) s += `<li><strong>${escape(k)}:</strong> ${escape(v.join(', '))}</li>`;
    else s += `<li><strong>${escape(k)}:</strong> ${escape(String(v))}</li>`;
  }
  s += `</ul>`;
  if (payload.summary) s += `<h3>Nachricht</h3><p>${escape(payload.summary)}</p>`;
  if (payload.packlist && payload.packlist.length) s += `<h3>Packliste</h3><ul>${payload.packlist.map(i=>`<li>${escape(i)}</li>`).join('')}</ul>`;
  return s;
}
function escape(s){ return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

app.listen(PORT, ()=>console.log(`Server listening on ${PORT}`));
