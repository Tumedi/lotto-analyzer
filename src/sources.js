const games = require('./games');

const UA = 'Mozilla/5.0 (compatible; lotto-analyzer/1.0)';
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];

async function getText(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.text();
}

// Mega Millions: the official draw history is published as open data by New York State
// (same data the megamillions.com "previous drawings" page shows).
async function fetchMegaMillions() {
  const out = [];
  const pageSize = 5000;
  for (let offset = 0; ; offset += pageSize) {
    const url = `https://data.ny.gov/resource/5xaw-6ayf.json?$limit=${pageSize}&$offset=${offset}&$order=draw_date`;
    const rows = JSON.parse(await getText(url));
    for (const r of rows) {
      const numbers = String(r.winning_numbers || '').trim().split(/\s+/).map(Number);
      out.push({ date: String(r.draw_date).slice(0, 10), numbers, bonus: Number(r.mega_ball) || null });
    }
    if (rows.length < pageSize) break;
  }
  return out;
}

// South Africa Lotto: best-effort scrape of za.national-lottery.com. The page layout is not
// guaranteed, so for full history prefer the import box.
async function fetchLotto() {
  const html = await getText('https://za.national-lottery.com/lotto/results');
  return parseLottoHtml(html);
}

function parseLottoHtml(html) {
  const g = games.lotto;
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
  const dateRe = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join('|')})\\s+(\\d{4})`, 'gi');
  const hits = [...text.matchAll(dateRe)];
  const out = [];
  hits.forEach((m, i) => {
    const chunk = text.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined);
    const nums = (chunk.match(/\b\d{1,2}\b/g) || []).slice(0, g.mainCount + 1).map(Number);
    if (nums.length < g.mainCount) return;
    const mm = String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0');
    out.push({
      date: `${m[3]}-${mm}-${m[1].padStart(2, '0')}`,
      numbers: nums.slice(0, g.mainCount),
      bonus: nums[g.mainCount] ?? null,
    });
  });
  return out;
}

// Free-form import. One draw per line: a date (YYYY-MM-DD, DD/MM/YYYY or "29 November 2025")
// followed by the main numbers and then the bonus ball, separated by spaces/commas/dashes.
function parseImport(gameId, text) {
  const g = games[gameId];
  const out = [];
  const bad = [];
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    let date = null;
    let m;
    if ((m = line.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) date = m[0];
    else if ((m = line.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/))) {
      date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    } else if ((m = line.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join('|')})\\s+(\\d{4})\\b`, 'i')))) {
      date = `${m[3]}-${String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if (!date) { bad.push(raw); continue; }
    line = line.replace(m[0], ' ');
    const nums = (line.match(/\d+/g) || []).map(Number);
    if (nums.length < g.mainCount) { bad.push(raw); continue; }
    out.push({ date, numbers: nums.slice(0, g.mainCount), bonus: nums[g.mainCount] ?? null });
  }
  return { draws: out, unparsed: bad };
}

async function sync(gameId) {
  return gameId === 'megamillions' ? fetchMegaMillions() : fetchLotto();
}

module.exports = { sync, parseImport, parseLottoHtml };
