const http = require('http');
const fs = require('fs');
const path = require('path');
const games = require('./src/games');
const store = require('./src/store');
const sources = require('./src/sources');
const analysis = require('./src/analysis');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5e6) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
  });
}

async function api(req, res, url) {
  const m = url.pathname.match(/^\/api\/(games|(\w+)\/(draws|stats|sync|import|generate|check))$/);
  if (!m) return send(res, 404, { error: 'Not found' });
  if (m[1] === 'games') return send(res, 200, Object.values(games));
  const [, , gameId, action] = m;
  if (!games[gameId]) return send(res, 404, { error: 'Unknown game' });
  const draws = store.load(gameId);
  const body = req.method === 'POST' ? await readBody(req) : '';
  const json = () => (body ? JSON.parse(body) : {});

  switch (action) {
    case 'draws': return send(res, 200, draws.slice(0, +url.searchParams.get('limit') || 100));
    case 'stats': return send(res, 200, analysis.analyze(gameId, draws));
    case 'sync': {
      const fetched = await sources.sync(gameId);
      if (!fetched.length) throw new Error('Source returned no draws it could parse. Use Import instead.');
      return send(res, 200, store.merge(gameId, fetched));
    }
    case 'import': {
      const { draws: parsed, unparsed } = sources.parseImport(gameId, body);
      return send(res, 200, { ...store.merge(gameId, parsed), unparsedLines: unparsed.length });
    }
    case 'generate': {
      const { count = 5, strategy = 'random' } = json();
      return send(res, 200, analysis.generate(gameId, draws, { count: Math.min(+count || 5, 50), strategy }));
    }
    case 'check': {
      const { numbers, bonus } = json();
      return send(res, 200, analysis.check(gameId, draws, (numbers || []).map(Number), bonus ? +bonus : null));
    }
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    send(res, 200, fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    send(res, 400, { error: e.message });
  }
}).listen(PORT, () => console.log(`Lotto analyzer running at http://localhost:${PORT}`));
