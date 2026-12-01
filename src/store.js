const fs = require('fs');
const path = require('path');
const games = require('./games');

const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

function file(gameId) {
  return path.join(DIR, `${gameId}.json`);
}

function load(gameId) {
  try {
    return JSON.parse(fs.readFileSync(file(gameId), 'utf8'));
  } catch {
    return [];
  }
}

function validDraw(game, d) {
  const g = games[game];
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return false;
  if (!Array.isArray(d.numbers) || d.numbers.length !== g.mainCount) return false;
  if (new Set(d.numbers).size !== g.mainCount) return false;
  if (!d.numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= g.mainMax)) return false;
  if (d.bonus != null && !(Number.isInteger(d.bonus) && d.bonus >= 1 && d.bonus <= 70)) return false;
  return true;
}

// Merge new draws into the store (dedupe by date), newest first.
function merge(gameId, incoming) {
  const byDate = new Map(load(gameId).map((d) => [d.date, d]));
  let added = 0;
  let rejected = 0;
  for (const d of incoming) {
    if (!validDraw(gameId, d)) { rejected++; continue; }
    const clean = { date: d.date, numbers: [...d.numbers].sort((a, b) => a - b), bonus: d.bonus ?? null };
    if (!byDate.has(d.date)) added++;
    byDate.set(d.date, clean);
  }
  const all = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file(gameId), JSON.stringify(all));
  return { added, rejected, total: all.length };
}

module.exports = { load, merge };
