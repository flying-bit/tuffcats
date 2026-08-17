// POST /api/register { name: "catphoto", w: "<base64 webhook>" } → stores in Redis
const { Redis } = require('@upstash/redis');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = {};
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch (e) { return res.status(400).json({ error: 'bad body' }); }

  const { name, w: rawWebhook } = body;
  if (!name || !rawWebhook) {
    return res.status(400).json({ error: 'missing name or w' });
  }

  // Decode base64url webhook
  let webhook;
  try {
    webhook = Buffer.from(rawWebhook, 'base64url').toString('utf8');
  } catch (e) {
    webhook = rawWebhook;
  }

  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return res.status(500).json({ error: 'Redis not configured — add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to Vercel env vars' });
  }

  const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });

  const cleanName = name.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 50);
  await redis.set(`iplog:${cleanName}`, webhook, { ex: 86400 * 30 }); // 30 day TTL

  return res.status(200).json({ ok: true, name: cleanName });
};
