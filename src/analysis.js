const crypto = require('crypto');
const games = require('./games');

const sum = (a) => a.reduce((x, y) => x + y, 0);
const key = (nums) => [...nums].sort((a, b) => a - b).join('-');
const randInt = (n) => crypto.randomInt(n); // 0..n-1

function countConsecutive(nums) {
  const s = [...nums].sort((a, b) => a - b);
  let c = 0;
  for (let i = 1; i < s.length; i++) if (s[i] === s[i - 1] + 1) c++;
  return c;
}

function distribution(values) {
  const m = {};
  for (const v of values) m[v] = (m[v] || 0) + 1;
  return m;
}

// Features describing "the way the numbers show up" in one draw.
function features(g, nums) {
  const odd = nums.filter((n) => n % 2).length;
  const low = nums.filter((n) => n <= g.mainMax / 2).length;
  const decades = distribution(nums.map((n) => Math.floor((n - 1) / 10)));
  const lastDigits = distribution(nums.map((n) => n % 10));
  return {
    oddEven: `${odd} odd / ${nums.length - odd} even`,
    lowHigh: `${low} low / ${nums.length - low} high`,
    sum: sum(nums),
    consecutivePairs: countConsecutive(nums),
    sameLastDigit: Math.max(...Object.values(lastDigits)) > 1,
    decadesUsed: Object.keys(decades).length,
  };
}

function analyze(gameId, draws) {
  const g = games[gameId];
  const n = draws.length;
  if (!n) return { draws: 0 };
  const freq = Array(g.mainMax + 1).fill(0);
  const lastSeen = Array(g.mainMax + 1).fill(-1); // index in newest-first list
  const bonusFreq = Array(g.bonusMax + 71).fill(0);
  const pairs = {};
  const patterns = { oddEven: {}, lowHigh: {}, consecutivePairs: {}, decadesUsed: {} };
  const sums = [];
  let sameLastDigit = 0;
  let repeatsFromPrev = [];

  draws.forEach((d, i) => {
    d.numbers.forEach((x) => {
      freq[x]++;
      if (lastSeen[x] === -1) lastSeen[x] = i;
    });
    if (d.bonus) bonusFreq[d.bonus]++;
    const f = features(g, d.numbers);
    for (const k of Object.keys(patterns)) patterns[k][f[k]] = (patterns[k][f[k]] || 0) + 1;
    sums.push(f.sum);
    if (f.sameLastDigit) sameLastDigit++;
    const s = [...d.numbers].sort((a, b) => a - b);
    for (let a = 0; a < s.length; a++) for (let b = a + 1; b < s.length; b++) {
      const k = `${s[a]}-${s[b]}`;
      pairs[k] = (pairs[k] || 0) + 1;
    }
    if (i + 1 < n) repeatsFromPrev.push(d.numbers.filter((x) => draws[i + 1].numbers.includes(x)).length);
  });

  const numbers = [];
  for (let x = 1; x <= g.mainMax; x++) {
    numbers.push({ number: x, count: freq[x], pct: +((freq[x] / (n * g.mainCount)) * 100).toFixed(2), drawsSince: lastSeen[x] === -1 ? n : lastSeen[x] });
  }
  const bonus = [];
  for (let x = 1; x <= Math.max(g.bonusMax, ...draws.map((d) => d.bonus || 0)); x++) bonus.push({ number: x, count: bonusFreq[x] });

  sums.sort((a, b) => a - b);
  const q = (p) => sums[Math.min(n - 1, Math.floor(p * n))];
  const topPairs = Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([pair, count]) => ({ pair, count }));

  // Exact repeats of an entire combination
  const seen = {};
  const repeats = [];
  for (const d of draws) {
    const k = key(d.numbers);
    if (seen[k]) repeats.push({ numbers: k, dates: [seen[k], d.date] }); else seen[k] = d.date;
  }

  const toRows = (obj) => Object.entries(obj).map(([label, count]) => ({ label, count, pct: +((count / n) * 100).toFixed(1) })).sort((a, b) => b.count - a.count);
  const avgRepeat = repeatsFromPrev.length ? sum(repeatsFromPrev) / repeatsFromPrev.length : 0;

  return {
    draws: n,
    from: draws[n - 1].date,
    to: draws[0].date,
    numbers,
    hot: [...numbers].sort((a, b) => b.count - a.count).slice(0, 10),
    cold: [...numbers].sort((a, b) => a.count - b.count).slice(0, 10),
    overdue: [...numbers].sort((a, b) => b.drawsSince - a.drawsSince).slice(0, 10),
    bonus,
    topPairs,
    patterns: {
      oddEven: toRows(patterns.oddEven),
      lowHigh: toRows(patterns.lowHigh),
      consecutivePairs: toRows(patterns.consecutivePairs),
      decadesUsed: toRows(patterns.decadesUsed),
    },
    sum: { min: sums[0], p25: q(0.25), median: q(0.5), p75: q(0.75), max: sums[n - 1], mean: +(sum(sums) / n).toFixed(1) },
    sameLastDigitPct: +((sameLastDigit / n) * 100).toFixed(1),
    avgRepeatFromPreviousDraw: +avgRepeat.toFixed(2),
    repeatedCombinations: repeats,
    expectedPerNumberPct: +(100 / g.mainMax * g.mainCount).toFixed(2),
  };
}

// ---- generation ----
function drawUnique(g, weightFn) {
  const picked = [];
  const pool = Array.from({ length: g.mainMax }, (_, i) => i + 1);
  while (picked.length < g.mainCount) {
    const weights = pool.map((x) => (picked.includes(x) ? 0 : weightFn(x)));
    const total = sum(weights);
    let r = Math.random() * total; // weights are fractional; crypto used for the uniform case
    let idx = 0;
    for (; idx < pool.length; idx++) { r -= weights[idx]; if (r <= 0) break; }
    picked.push(pool[Math.min(idx, pool.length - 1)]);
  }
  return picked.sort((a, b) => a - b);
}

function uniformPick(g) {
  const set = new Set();
  while (set.size < g.mainCount) set.add(randInt(g.mainMax) + 1);
  return [...set].sort((a, b) => a - b);
}

function generate(gameId, draws, { count = 5, strategy = 'random' } = {}) {
  const g = games[gameId];
  const stats = draws.length ? analyze(gameId, draws) : null;
  if (strategy !== 'random' && !stats) throw new Error('This strategy needs draw history. Sync or import history first.');
  const known = new Set(draws.map((d) => key(d.numbers)));
  const out = [];
  let guard = 0;

  const modal = (rows) => rows[0] && rows[0].label;
  const balanced = stats && {
    oddEven: new Set(stats.patterns.oddEven.slice(0, 2).map((r) => r.label)),
    lowHigh: new Set(stats.patterns.lowHigh.slice(0, 2).map((r) => r.label)),
    lo: stats.sum.p25, hi: stats.sum.p75,
  };

  while (out.length < count && guard++ < 20000) {
    let nums;
    if (strategy === 'hot') nums = drawUnique(g, (x) => 1 + stats.numbers[x - 1].count);
    else if (strategy === 'cold') nums = drawUnique(g, (x) => 1 + stats.numbers[x - 1].drawsSince);
    else nums = uniformPick(g);

    if (strategy === 'balanced') {
      // keep only combinations that look like typical history: common odd/even + low/high split, sum in the middle half
      const f = features(g, nums);
      if (!balanced.oddEven.has(f.oddEven) || !balanced.lowHigh.has(f.lowHigh) || f.sum < balanced.lo || f.sum > balanced.hi) continue;
    }
    if (known.has(key(nums)) || out.some((o) => key(o.numbers) === key(nums))) continue; // never draw before
    out.push({
      numbers: nums,
      bonus: randInt(g.bonusMax) + 1,
      features: features(g, nums),
      closest: closest(draws, nums),
    });
  }
  return out;
}

// Best historical match for a combination.
function closest(draws, nums) {
  let best = null;
  for (const d of draws) {
    const m = d.numbers.filter((x) => nums.includes(x));
    if (!best || m.length > best.matches.length) best = { date: d.date, matches: m };
  }
  return best && { date: best.date, matchCount: best.matches.length, matches: best.matches };
}

function check(gameId, draws, nums, bonus) {
  const g = games[gameId];
  const s = [...new Set(nums)].sort((a, b) => a - b);
  if (s.length !== g.mainCount || !s.every((x) => Number.isInteger(x) && x >= 1 && x <= g.mainMax)) {
    throw new Error(`Enter ${g.mainCount} different numbers between 1 and ${g.mainMax}.`);
  }
  const exact = draws.filter((d) => key(d.numbers) === key(s)).map((d) => d.date);
  const hist = {};
  const near = [];
  for (const d of draws) {
    const m = d.numbers.filter((x) => s.includes(x)).length;
    hist[m] = (hist[m] || 0) + 1;
    if (m >= g.mainCount - 1 && !exact.includes(d.date)) near.push({ date: d.date, numbers: d.numbers, matches: m });
  }
  const stats = draws.length ? analyze(gameId, draws) : null;
  return {
    numbers: s,
    features: features(g, s),
    drawnBefore: exact,
    matchDistribution: hist,
    nearMisses: near.slice(0, 20),
    bonusSeen: bonus ? draws.filter((d) => d.bonus === bonus).length : null,
    numberFrequency: stats ? s.map((x) => ({ number: x, count: stats.numbers[x - 1].count, drawsSince: stats.numbers[x - 1].drawsSince })) : [],
  };
}

module.exports = { analyze, generate, check };
