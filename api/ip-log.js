// Vercel API Route: /api/ip-log
// POST /api/ip-log { name: "catphoto" } → looks up webhook from Redis, logs IP
const { Redis } = require('@upstash/redis');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  res.setHeader('Access-Control-Allow-Origin', '*');

  let name;
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    name = body.name;
  } catch (e) {
    return res.status(400).json({ error: 'bad body' });
  }

  if (!name) {
    return res.status(400).json({ error: 'missing name' });
  }

  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return res.status(500).json({ error: 'Redis not configured' });
  }

  // Look up webhook from Redis
  const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });

  const webhookUrl = await redis.get(`iplog:${name}`);
  if (!webhookUrl) {
    return res.status(404).json({ error: 'not found' });
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    || req.headers['x-real-ip']
    || 'unknown';

  const userAgent = req.headers['user-agent'] || 'unknown';
  const referer = req.headers['referer'] || req.headers['referrer'] || 'direct';
  const country = req.headers['cf-ipcountry'] || '??';
  const acceptLang = req.headers['accept-language'] || 'unknown';
  const timestamp = new Date().toISOString();

  let browser = 'Unknown';
  let os = 'Unknown';
  const ua = userAgent.toLowerCase();
  if (ua.includes('firefox')) browser = 'Firefox';
  else if (ua.includes('edg')) browser = 'Edge';
  else if (ua.includes('chrome')) browser = 'Chrome';
  else if (ua.includes('safari')) browser = 'Safari';
  else if (ua.includes('opera') || ua.includes('opr')) browser = 'Opera';

  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';

  let city = '??', region = '??', org = '??';
  try {
    const geoRes = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,regionName,city,org,isp`);
    if (geoRes.ok) {
      const geo = await geoRes.json();
      if (geo.status === 'success') {
        city = geo.city || '??';
        region = geo.regionName || '??';
        org = geo.org || geo.isp || '??';
      }
    }
  } catch (e) {}

  const embed = {
    title: `\ud83c\udfaf IP Logged \u2014 ${name}`,
    color: 0xff0000,
    fields: [
      { name: '\ud83c\udf10 IP Address', value: `\`${ip}\``, inline: true },
      { name: '\ud83d\udccd Location', value: `${city}, ${region} [${country}]`, inline: true },
      { name: '\ud83c\udfe2 ISP / Org', value: org.length > 100 ? org.slice(0, 97) + '...' : org, inline: false },
      { name: '\ud83d\udcbb OS', value: os, inline: true },
      { name: '\ud83e\udded Browser', value: browser, inline: true },
      { name: '\ud83c\udf10 Language', value: acceptLang.split(',')[0], inline: true },
      { name: '\ud83d\udd17 Referer', value: referer.length > 200 ? referer.slice(0, 197) + '...' : referer, inline: false },
      { name: '\ud83d\udcf1 User Agent', value: userAgent.length > 250 ? userAgent.slice(0, 247) + '...' : userAgent, inline: false },
    ],
    footer: { text: 'IP Logger \u00a9 tuffcats' },
    timestamp: timestamp,
  };

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'tuffcats',
        avatar_url: 'https://cdn-icons-png.flaticon.com/512/2917/2917995.png',
        embeds: [embed],
      }),
    });
  } catch (e) {}

  res.status(200).json({ ok: true });
};
