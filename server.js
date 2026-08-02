require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// CORS – erlaubt alle Origins (für Entwicklung)
// Für Produktion: origin: 'https://deine-domain.de' eintragen
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || '*',
  methods: ['GET', 'POST'],
}));

app.use(express.json());
app.use(express.static('public'));

// Rate Limiter: max. 30 Anfragen pro Minute pro IP
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Zu viele Anfragen. Bitte warten Sie eine Minute.' },
});
app.use('/api/', limiter);

// ── Health-Check ─────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Reiseplaner Backend läuft ✓' });
});

// ── Claude Chat-Endpunkt (Streaming) ─────────────────────────
app.post('/api/chat', async (req, res) => {
  const { messages } = req.body;

  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages fehlt oder ungültig.' });
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY nicht gesetzt.' });
  }

  const SYSTEM_PROMPT = `Du bist ein detaillierter, proaktiver Reiseplaner. 
Frag gezielt nach fehlenden Angaben und liefere vollständige, praktisch umsetzbare 
Ergebnisse in klaren Abschnitten. Schreibe in gut lesbarem Deutsch.
Wenn etwas unklar ist, schlage sinnvolle Standardannahmen vor.

Du hilfst bei: Reiseplanung, Tagesprogrammen, Packlisten, Visum-Check, 
Impfempfehlungen, Kulturhinweisen, Währungstipps und Haushalts-Checklisten.`;

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        messages,
        stream: true,
      }),
    });

    if (!upstream.ok) {
      const err = await upstream.json();
      return res.status(upstream.status).json({ error: err });
    }

    // Streaming direkt weiterleiten
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
    res.end();

  } catch (err) {
    console.error('Fehler:', err);
    res.status(500).json({ error: 'Interner Serverfehler.' });
  }
});

// ── Booking.com Deeplink-Generator ───────────────────────────
app.post('/api/booking-link', (req, res) => {
  const { destination, checkin, checkout, adults = 2, rooms = 1 } = req.body;

  if (!destination || !checkin || !checkout) {
    return res.status(400).json({ error: 'destination, checkin und checkout sind erforderlich.' });
  }

  const url = new URL('https://www.booking.com/searchresults.de.html');
  url.searchParams.set('ss', destination);
  url.searchParams.set('checkin', checkin);
  url.searchParams.set('checkout', checkout);
  url.searchParams.set('group_adults', adults);
  url.searchParams.set('no_rooms', rooms);
  url.searchParams.set('lang', 'de');

  res.json({ url: url.toString() });
});

app.listen(PORT, () => {
  console.log(`✓ Server läuft auf Port ${PORT}`);
});
