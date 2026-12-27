const http = require('http');
const fs = require('fs');
const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY) { console.error('ANTHROPIC_API_KEY არ არის მითითებული'); process.exit(1); }

const hits = new Map();                       // მოთხოვნების ლიმიტი IP-ის მიხედვით
setInterval(() => hits.clear(), 60 * 60 * 1000);
let total = 0;                                // საერთო დღიური ლიმიტი
setInterval(() => { total = 0; }, 24 * 60 * 60 * 1000);

const json = (res, code, data) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(__dirname + '/public/index.html'));
  }
  if (req.method !== 'POST' || req.url !== '/api/chat') return json(res, 404, {});

  const chunks = [];
  let size = 0;
  req.on('data', c => { size += c.length; if (size > 50000) req.destroy(); else chunks.push(c); });
  req.on('end', async () => {
    try {
      const ip = req.socket.remoteAddress;
      const n = (hits.get(ip) || 0) + 1;
      hits.set(ip, n);
      if (n > 30 || ++total > 500) return json(res, 429, {});

      const { messages } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-haiku-5-5',
          max_tokens: 1000,
          system: 'შენ ხარ ნიკოლოზი, მეგობრული AI ასისტენტი. უპასუხე მომხმარებლის ენაზე, Markdown-ის გარეშე.',
          messages: messages.slice(-21).map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))
        })
      });
      const data = await r.json();
      if (!r.ok) { console.error(data); return json(res, r.status === 429 ? 429 : 502, {}); }
      json(res, 200, { text: data.content.filter(b => b.type === 'text').map(b => b.text).join('') });
    } catch (e) {
      console.error(e);
      json(res, 400, {});
    }
  });
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
