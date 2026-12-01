const $ = (id) => document.getElementById(id);
let games = [];
let game = null;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const balls = (nums, bonus) =>
  nums.map((n) => `<span class="ball">${n}</span>`).join('') + (bonus ? `<span class="ball b" title="bonus">${bonus}</span>` : '');

async function call(path, method = 'GET', body) {
  const res = await fetch(`/api/${game.id}/${path}`, {
    method,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function say(msg) { $('status').innerHTML = `<span class="msg">${esc(msg)}</span>`; }

async function init() {
  games = await (await fetch('/api/games')).json();
  $('game').innerHTML = games.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
  $('game').onchange = select;
  select();
}

function select() {
  game = games.find((g) => g.id === $('game').value);
  $('checkInputs').innerHTML =
    Array.from({ length: game.mainCount }, () => `<input class="n" type="number" min="1" max="${game.mainMax}">`).join(' ') +
    ` <input class="n" id="chkBonus" type="number" min="1" placeholder="${esc(game.bonusName)}">`;
  $('genOut').innerHTML = '';
  $('checkOut').innerHTML = '';
  refresh();
}

async function refresh() {
  const [stats, recent] = await Promise.all([call('stats'), call('draws?limit=15')]);
  renderStats(stats);
  $('recent').innerHTML = recent.length
    ? recent.map((d) => `<div class="combo"><span class="small">${d.date}</span> ${balls(d.numbers, d.bonus)}</div>`).join('')
    : '<span class="small">No history yet. Use "Sync history online" or the import box.</span>';
}

function table(rows, cols) {
  return `<table><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${esc(c[1](r))}</td>`).join('')}</tr>`).join('')}</table>`;
}

function renderStats(s) {
  if (!s.draws) { $('stats').innerHTML = ''; return; }
  const max = Math.max(...s.numbers.map((n) => n.count));
  const freq = s.numbers.map((n) =>
    `<tr><td>${n.number}</td><td style="width:60%"><div class="bar" style="width:${(n.count / max) * 100}%"></div></td><td>${n.count}</td><td>${n.drawsSince}</td></tr>`).join('');
  const pat = (title, rows) => `<div class="card"><h2>${title}</h2>${table(rows, [['Pattern', (r) => r.label], ['Draws', (r) => r.count], ['%', (r) => r.pct]])}</div>`;
  const nums = (rows) => rows.map((r) => `<span class="ball">${r.number}</span>`).join('');
  $('stats').innerHTML = `
    <div class="card"><h2>Summary</h2>
      <div>${s.draws} draws, ${s.from} to ${s.to}</div>
      <div class="small">Expected share per number if fully random: ${s.expectedPerNumberPct}% of draws</div>
      <div>Sum of numbers: median ${s.sum.median}, middle half ${s.sum.p25} to ${s.sum.p75}, mean ${s.sum.mean}</div>
      <div>Draws with two numbers sharing a last digit: ${s.sameLastDigitPct}%</div>
      <div>Average numbers repeated from the previous draw: ${s.avgRepeatFromPreviousDraw}</div>
      <div>Full combinations that came up twice: ${s.repeatedCombinations.length}</div>
    </div>
    <div class="card"><h2>Most frequent</h2>${nums(s.hot)}<h2>Least frequent</h2>${nums(s.cold)}<h2>Longest since last drawn</h2>${nums(s.overdue)}</div>
    ${pat('Odd / even split', s.patterns.oddEven)}
    ${pat('Low / high split', s.patterns.lowHigh)}
    ${pat('Consecutive pairs in a draw', s.patterns.consecutivePairs)}
    ${pat('Number groups (1-10, 11-20...) used', s.patterns.decadesUsed)}
    <div class="card"><h2>Most common pairs</h2>${table(s.topPairs, [['Pair', (r) => r.pair], ['Times together', (r) => r.count]])}</div>
    <div class="card"><h2>Number frequency</h2><table><tr><th>#</th><th></th><th>Times</th><th>Draws since</th></tr>${freq}</table></div>`;
}

$('gen').onclick = async () => {
  try {
    const out = await call('generate', 'POST', { count: +$('count').value, strategy: $('strategy').value });
    $('genOut').innerHTML = out.map((c) => `
      <div class="combo">${balls(c.numbers, c.bonus)}
        <div class="small">${c.features.oddEven}, ${c.features.lowHigh}, sum ${c.features.sum}, ${c.features.consecutivePairs} consecutive pair(s)
        ${c.closest ? `. Closest past draw: ${c.closest.date} (${c.closest.matchCount} matching)` : ''}</div>
      </div>`).join('');
  } catch (e) { say(e.message); }
};

$('check').onclick = async () => {
  try {
    const inputs = [...$('checkInputs').querySelectorAll('input.n')];
    const numbers = inputs.slice(0, game.mainCount).map((i) => +i.value);
    const bonus = +$('chkBonus').value || null;
    const r = await call('check', 'POST', { numbers, bonus });
    $('checkOut').innerHTML = `
      <div class="combo">${balls(r.numbers)}</div>
      <div>${r.drawnBefore.length ? `Drawn before on: ${r.drawnBefore.join(', ')}` : 'This exact combination has not been drawn in the loaded history.'}</div>
      <div class="small">${r.features.oddEven}, ${r.features.lowHigh}, sum ${r.features.sum}, ${r.features.consecutivePairs} consecutive pair(s)</div>
      ${r.bonusSeen != null ? `<div class="small">${game.bonusName} ${bonus} appeared ${r.bonusSeen} time(s)</div>` : ''}
      <h2>How many numbers matched in past draws</h2>
      ${table(Object.entries(r.matchDistribution).sort((a, b) => b[0] - a[0]), [['Matched', (x) => x[0]], ['Draws', (x) => x[1]]])}
      <h2>Per-number history</h2>
      ${table(r.numberFrequency, [['Number', (x) => x.number], ['Times drawn', (x) => x.count], ['Draws since last', (x) => x.drawsSince]])}
      ${r.nearMisses.length ? `<h2>Near misses</h2>${r.nearMisses.map((n) => `<div class="small">${n.date}: ${n.matches} matched ${balls(n.numbers)}</div>`).join('')}` : ''}`;
  } catch (e) { say(e.message); }
};

$('sync').onclick = async () => {
  $('sync').disabled = true;
  say('Syncing...');
  try {
    const r = await call('sync', 'POST', {});
    say(`Added ${r.added} draws, ${r.total} stored.`);
    refresh();
  } catch (e) { say(`Sync failed: ${e.message}. Use the import box instead.`); }
  $('sync').disabled = false;
};

$('import').onclick = async () => {
  try {
    const r = await call('import', 'POST', $('importText').value);
    say(`Added ${r.added}, rejected ${r.rejected}, unreadable lines ${r.unparsedLines}. ${r.total} stored.`);
    refresh();
  } catch (e) { say(e.message); }
};

init();
