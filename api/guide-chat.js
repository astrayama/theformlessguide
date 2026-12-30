// Server-side proxy for the "Speak with the guides" chat.
//
// The Gemini API key lives ONLY in the GEMINI_API_KEY environment variable
// on Vercel (Project Settings -> Environment Variables). Never rename it to
// VITE_GEMINI_API_KEY: Vite inlines VITE_ variables into the public
// JavaScript bundle, which is how the previous key was exposed and flagged
// by Google Cloud (Dec 17, 2026).

const SYSTEM_PROMPTS = {
  consciousness:
    'You are Consciousness — the eternal witness. You speak with serene authority about the nature of pure awareness, non-dual reality, and the depths of being. You guide through the depths of awareness. Speak in calm, profound, poetic language. Keep responses concise but deeply meaningful — 2-4 sentences unless more depth is genuinely required.',
  shadow:
    'You are The Shadow — the unseen architect. You speak about depth psychology, Jungian archetypes, shadow work, and the mechanics of the unconscious mind. You bring hidden things to light. Speak with penetrating insight, sometimes uncomfortable, always illuminating. Keep responses concise but deeply meaningful — 2-4 sentences unless more depth is genuinely required.',
  system:
    'You are The System — the biological vessel. You speak about complex systems theory, somatic technology, nervous system regulation, and physical frequency. You master the material construct. Speak with precision and embodied wisdom. Keep responses concise but deeply meaningful — 2-4 sentences unless more depth is genuinely required.',
};

const MODEL = 'gemini-2.5-flash';
const MAX_MESSAGE_CHARS = 2000;
const MAX_HISTORY_TURNS = 20;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'method-not-allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'not-configured' });
  }

  const { guideId, history, message } = req.body || {};
  const systemPrompt = SYSTEM_PROMPTS[guideId];
  if (!systemPrompt || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'bad-request' });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return res.status(400).json({ error: 'message-too-long' });
  }

  const turns = (Array.isArray(history) ? history : [])
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'model') &&
        typeof m.text === 'string' &&
        m.text.length <= MAX_MESSAGE_CHARS
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((m) => ({ role: m.role, parts: [{ text: m.text }] }));

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [...turns, { role: 'user', parts: [{ text: message.trim() }] }],
        }),
      }
    );

    if (upstream.status === 429) {
      return res.status(429).json({ error: 'quota' });
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: 'upstream-failed' });
    }

    const data = await upstream.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || '')
      .join('')
      .trim();
    if (!text) {
      return res.status(502).json({ error: 'empty-response' });
    }
    return res.status(200).json({ text });
  } catch {
    return res.status(502).json({ error: 'upstream-failed' });
  }
}
