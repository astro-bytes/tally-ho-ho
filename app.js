// Tally Ho Ho's own screens. Connections, joining, saved games and seats come from game-kit.
"use strict";
const APP = {
  key: 'pirate', name: 'Tally Ho Ho', least: 2, ordered: true,
  note: "Unofficial. Not affiliated with or endorsed by Grandpa Beck's Games.",
  invite: 'Join our Skull King game on Tally Ho Ho!', lastStep: 'Each round, lock in your secret bid, play your cards, then enter the tricks you won.',
  describe: o => describe(o), enterFor: id => openEntry(id), dealBy: 'deal', turn: s => dealing(s),
};
let pick = { key: '', bid: null, shot: 'grapeshot' };   // my bid before it's locked in
let draft = null;                                      // what's being entered in the open form

function describe(o) {
  const length = o.length === 'custom' ? `Custom: ${o.custom.join(', ')} cards` : `${Game.LENGTHS[o.length].name}: ${Game.LENGTHS[o.length].about}`;
  const extras = [o.cannonball && 'Cannonball', o.kraken && 'Kraken', o.whale && 'White Whale', o.loot && 'Loot', o.pirates && 'pirate abilities'].filter(Boolean);
  return `${length}. ${o.scoring === 'rascal' ? "Rascal's" : "Skull King's"} scoring${extras.length ? ` with ${list(extras)}` : ', no extras'}.`;
}

const num = n => n.toLocaleString().replace('-', '−');
const needsHelp = (s, p) => s.host === s.me && p.id !== s.me && (p.noPhone || !p.online) && !p.out;
const bidNow = (s, p) => Game.finalBid(p.bid, p.entry || {}, s.cards);

function news(s, me) {
  const inRound = s.players.filter(p => !p.out);
  if (s.phase === 'over') {
    const top = Math.max(...s.players.map(p => p.score)), names = s.players.filter(p => p.score === top).map(p => p.name);
    return `${list(names)} ${names.length > 1 ? 'tie' : 'wins'} with ${top.toLocaleString()}!`;
  }
  if (me.out) return "You're in from the next round.";
  if (s.phase === 'bid') return me.hasBid ? 'Waiting for the other bids…' : 'How many tricks will you win?';
  if (s.phase === 'play') {
    if (s.problems.length) return s.problems[0];
    if (inRound.every(p => p.entry)) return s.host === s.me ? 'Check the entries, then score the round.' : 'Waiting for the host to score.';
    return `Bids add up to ${inRound.reduce((n, p) => n + p.bid, 0)} for ${plural(s.cards, 'trick')}.`;
  }
  const last = me.results.at(-1);
  return last?.round === s.round ? `Bid ${last.bid}, won ${last.tricks}: ${signed(last.points)} points.` : 'Round over.';
}

function numbers(box, max, chosen) {
  if (box.childElementCount !== max + 1) box.replaceChildren(...Array.from({ length: max + 1 }, (_, n) => { const b = el('button', n); b.type = 'button'; b.dataset.n = n; return b; }));
  for (const b of box.children) b.setAttribute('aria-pressed', Number(b.dataset.n) === chosen);
}

function drawControls(s, me) {
  const host = s.host === s.me, key = `${s.gameId}/${s.round}`, cut = !room && !link;
  if (pick.key !== key) pick = { key, bid: null, shot: 'grapeshot' };
  const choosing = s.phase === 'bid' && !me.out && !me.hasBid;
  $('pad').hidden = !choosing;
  $('shots').hidden = !choosing || !s.opts.cannonball;
  if (choosing) {
    numbers($('pad'), s.cards, pick.bid);
    for (const b of $('shots').children) b.setAttribute('aria-pressed', b.dataset.shot === pick.shot);
  }
  const active = s.players.filter(p => !p.out), allIn = active.every(p => p.entry);
  $('main').hidden = me.out || !['bid', 'play'].includes(s.phase);
  $('main').disabled = cut || (choosing && pick.bid == null);
  $('main').className = me.hasBid && (s.phase === 'bid' || me.entry) ? '' : 'gold';
  $('main').textContent = s.phase === 'bid'
    ? me.hasBid ? 'Change my bid' : pick.bid == null ? 'Tap your bid' : `Lock in ${pick.bid}${s.opts.cannonball ? ` with ${pick.shot}` : ''}`
    : me.entry ? 'Change my tricks' : 'Enter my tricks';
  $('score').hidden = !(host && s.phase === 'play' && allIn && (s.hold || s.problems.length));
  $('score').textContent = s.problems.length ? 'Score it anyway' : 'Score the round';
  $('next').hidden = !(host && s.phase === 'roundEnd');
}

function playerStatus(s, p) {
  const notes = [], last = p.results.at(-1);
  if (s.phase === 'lobby') {
    if (p.id === s.host) notes.push('Host');
    if (p.noPhone) notes.push('No phone');
  } else if (s.phase !== 'over' && p.out) notes.push('In next round');
  else if (s.phase === 'bid') notes.push(p.hasBid ? 'Bid is in' : last?.round === s.round - 1 ? `${last.tricks} of ${last.bid}` : 'Choosing');
  else if (s.phase === 'play') {
    // The host's button takes the place of the bid number, so the bid goes in the text.
    if (needsHelp(s, p)) notes.push(p.entry ? `${p.entry.tricks} of ${bidNow(s, p)}` : `Bid ${p.bid}`);
    else notes.push(p.entry ? `Won ${p.entry.tricks}` : `${num(p.score)} pts`);
    if (p.shot === 'cannonball') notes.push('cannonball');
  } else if (s.phase === 'roundEnd' && last?.round === s.round) notes.push(`${last.tricks} of ${last.bid}`);
  if ((s.phase === 'bid' || s.phase === 'play') && p.id === s.dealer) notes.push('deals');
  if (!p.online) notes.push('Offline');
  return notes.join(', ');
}

function drawPlayers(s) {
  const host = s.host === s.me, lobby = s.phase === 'lobby', bidding = s.phase === 'bid', playing = s.phase === 'play', over = s.phase === 'over';
  if (!host || over) editing = false;
  const top = Math.max(...s.players.map(p => p.score)), active = s.players.filter(p => !p.out);
  // Seats stay put during a round so nobody taps the wrong person. Between rounds, highest score first.
  const shown = lobby || bidding || playing || editing ? s.players : [...s.players].sort((a, b) => b.score - a.score);
  $('listTitle').textContent = editing ? 'Seating order' : lobby ? `Players (${s.players.length})` : playing ? 'Bids' : 'Scores';
  $('tally').textContent = editing ? '' : bidding ? `${active.filter(p => p.hasBid).length} of ${active.length} bids in` : playing ? `${active.filter(p => p.entry).length} of ${active.length} entered` : '';
  $('players').className = editing ? 'edit' : '';
  $('players').replaceChildren(...shown.map((p, i) => {
    const last = p.results.at(-1);
    const gold = over ? p.score === top : bidding ? p.hasBid : playing && !!p.entry;
    const li = el('li', null, 'p' + (p.id === s.me ? ' me' : '') + (gold && !p.out ? ' done' : ''));
    const who = el('div', null, 'who'), status = playerStatus(s, p);
    who.append(el('span', p.id === s.me ? 'You' : p.name, 'n'));
    if (status) who.append(el('small', status));
    li.append(who); li.dataset.face = p.id;
    if (editing) { editButtons(li, s, p, i, shown.length); return li; }
    if (playing && !p.out && !needsHelp(s, p)) li.append(el('b', bidNow(s, p)));
    else if (!lobby && !((bidding || playing) && needsHelp(s, p))) {
      // The score, with what last round did to it underneath until the new bid is in.
      const pts = el('b', num(p.score)), fresh = last && (last.round === s.round ? s.phase === 'roundEnd' : bidding && !p.hasBid && last.round === s.round - 1);
      if (fresh) pts.append(el('small', signed(last.points))); li.append(pts);
    }
    if ((bidding || playing) && needsHelp(s, p)) {
      const b = el('button', bidding ? 'Bid' : 'Won', 'proxy');
      b.setAttribute('aria-label', `${bidding ? 'Bid' : 'Enter tricks'} for ${p.name}`);
      b.dataset.enter = p.id;
      li.append(b);
    }
    return li;
  }));
}

// ---- Entry form: a bid for someone else, or tricks and bonuses for anyone ----

function openEntry(id) {
  const s = state, p = s.players.find(x => x.id === id), mine = id === s.me;
  const old = p.entry || {};
  draft = { id, key: `${s.gameId}/${s.round}/${s.phase}`, bidding: s.phase === 'bid', number: s.phase === 'bid' ? null : old.tricks ?? null, shot: 'grapeshot', wager: 0, harry: 0, ...old, loot: { ...old.loot } };
  for (const [key] of Game.BONUSES) draft[key] = old[key] || 0;
  $('entryTitle').textContent = mine ? `Round ${s.round}` : p.name;
  $('entryAsk').textContent = draft.bidding ? `${p.name}, how many tricks will you win?` : `${mine ? 'You' : p.name} bid ${p.bid}. How many tricks did ${mine ? 'you' : 'they'} win?`;
  $('entryPad').replaceChildren();
  drawEntry();
  $('entry').showModal(); $('entry').scrollTop = 0;
}

function step(label, note, key, max) {
  const row = el('div', null, 'step'), text = el('span', label);
  if (note) text.append(el('small', note));
  const [less, more] = [['−', -1], ['+', 1]].map(([sign, by]) => {
    const b = el('button', sign); b.type = 'button';
    b.setAttribute('aria-label', `${by < 0 ? 'Fewer' : 'More'}: ${label}`);
    const value = draft.loot[key] ?? draft[key] ?? 0;
    b.disabled = by < 0 ? value <= 0 : value >= max;
    b.onclick = () => { const now = (key in draft ? draft[key] : draft.loot[key] || 0) + by; if (key in draft) draft[key] = now; else draft.loot[key] = now; drawEntry(); };
    return b;
  });
  row.append(text, less, el('b', key in draft ? draft[key] : draft.loot[key] || 0), more);
  return row;
}

function choose(label, note, key, options) {
  const row = el('div', null, 'step'), text = el('span', label);
  if (note) text.append(el('small', note));
  row.append(text, ...options.map(([value, name]) => {
    const b = el('button', name, 'pick'); b.type = 'button';
    b.setAttribute('aria-pressed', draft[key] === value);
    b.onclick = () => { draft[key] = value; drawEntry(); };
    return b;
  }));
  return row;
}

const keepsNow = (s, p) => Game.keeps(s.opts, s.cards, p.bid, p.shot, { ...draft, tricks: draft.number || 0 });
function drawEntry() {
  const s = state, p = s.players.find(x => x.id === draft.id), rows = [];
  numbers($('entryPad'), s.cards, draft.number);
  if (draft.bidding) {
    if (s.opts.cannonball) rows.push(choose('Shot', '', 'shot', [['grapeshot', 'Grapeshot'], ['cannonball', 'Cannonball']]));
  } else {
    // A missed bid earns no bonuses, so don't ask about them.
    const keeps = keepsNow(s, p);
    if (draft.number && keeps) {
      rows.push(el('h2', 'Bonuses'));
      for (const [key, label, each, max] of Game.BONUSES) rows.push(step(label, `${each} points${max > 1 ? ' each' : ''}`, key, max));
      if (s.opts.loot && keeps === 1) for (const other of s.players) if (other.id !== p.id && !other.out) rows.push(step(`Loot won from ${other.name}`, '20 each if you both hit your bids', other.id, 2));
    }
    if (s.opts.pirates) {
      rows.push(el('h2', 'Pirate abilities'));
      rows.push(choose("Rascal's bet", '', 'wager', [[0, '0'], [10, '10'], [20, '20']]));
      rows.push(choose("Harry's bid change", '', 'harry', [[-1, '−1'], [0, '0'], [1, '+1']]));
    }
  }
  $('entryMore').replaceChildren(...rows);
  $('entrySave').disabled = draft.number == null;
  if (draft.bidding) $('entrySave').textContent = draft.number == null ? 'Tap a bid' : `Lock in ${draft.number}`;
  else {
    const loot = keepsNow(s, p) === 1 && Object.values(draft.loot).some(Boolean);
    $('entrySave').textContent = draft.number == null ? 'Tap the tricks won'
      : `Done: ${signed(Game.points(s.opts, s.cards, p.bid, p.shot, { ...draft, tricks: draft.number }))} points${loot ? ' plus Loot' : ''}`;
  }
}

// ---- Score sheets ----
// A grid with a column for each player or team. Totals sit right under the names, the leader's total is
// gold, and your own column is shaded all the way down.
function drawSheet() {
  const s = state, top = Math.max(...s.players.map(p => p.score)), rows = [];
  for (let n = 1; n <= s.round; n++) {
    const found = s.players.map(p => p.results.find(x => x.round === n));
    if (found.some(Boolean)) rows.push({ label: n, cells: found.map(x => !x ? { text: '–', mark: 'dim' } : { text: signed(x.points), sub: `${x.tricks === x.bid ? '✓' : '✕'} ${x.tricks} of ${x.bid}`, short: `${x.tricks}/${x.bid}`, mark: x.tricks === x.bid ? 'good' : 'bad' }) });
  }
  const short = sheetGrid('', s.players.map(p => ({ name: p.id === s.me ? 'You' : p.name, me: p.id === s.me, total: num(p.score), lead: rows.length > 0 && p.score === top })), rows);
  $('sheetNote').textContent = `${short ? '2/3' : '“2 of 3”'} means they won 2 tricks and bid 3.`;
}

// ---- Rules for this game. Only what the host turned on is listed. ----
function drawRules() {
  const s = state, o = s.opts, out = [], rascal = o.scoring === 'rascal';
  const title = text => out.push(el('h2', text));
  const para = text => out.push(el('p', text));
  const points = rows => { const ul = el('ul'); ul.append(...rows.filter(Boolean).map(([name, text]) => { const li = el('li'); li.append(el('b', name + ': '), text); return li; })); out.push(ul); };
  const card = (name, ...lines) => {
    const box = el('div', null, 'beats');
    box.append(el('b', name), ...lines.map(([label, text]) => { const d = el('div'); if (label) d.append(el('i', label + ' ')); d.append(text); return d; }));
    out.push(box);
  };
  const worth = (name, value) => { const row = el('div', null, 'worth'); row.append(el('span', name), el('b', value)); out.push(row); };

  title('What beats what');
  card('Skull King', ['Beats', 'Pirates and every number'], ['Loses to', 'Mermaids']);
  card('Pirate', ['Beats', 'Mermaids and every number'], ['Loses to', 'the Skull King']);
  card('Mermaid', ['Beats', 'the Skull King and every number'], ['Loses to', 'Pirates']);
  card('Tigress', ['', 'Say if she is a Pirate or an Escape when you play her.']);
  card('Black numbers', ['Beat', 'yellow, purple and green'], ['Lose to', 'Skull King, Pirates and Mermaids']);
  card('Yellow, purple and green', ['', 'The highest number in the color that was led wins, if nothing stronger is played.']);
  card(o.loot ? 'Escape and Loot' : 'Escape', ['Lose' + (o.loot ? '' : 's') + ' to', 'everything']);
  if (o.kraken) card('Kraken', ['', 'Destroys the trick, so nobody wins it. Whoever would have won leads next.']);
  if (o.whale) card('White Whale', ['', 'The highest number wins, whatever its color. Special cards can\'t win. If there are no numbers, nobody wins and the Whale\'s player leads next.']);
  points([
    ['Skull King, Pirate and Mermaid together', 'the Mermaid wins.'],
    ['Two Pirates or two Mermaids', 'the first one played wins.'],
    [o.loot ? 'All Escapes and Loot' : 'All Escapes', 'the first one played wins.'],
    o.kraken && o.whale && ['Kraken and White Whale together', 'the second one played takes effect.'],
  ]);

  title('Playing a trick');
  points([
    ['First lead', "the player to the dealer's left. After that, the winner of each trick leads."],
    ['Follow the color led', 'if you have it. You can always play a special card instead.'],
    [o.loot ? 'Escape or Loot led' : 'Escape led', 'the next player sets the color.'],
    ['Any other special card led', 'there is no color to follow.'],
    s.players.length === 2 && ['Two players', "deal a third hand for Graybeard's ghost. He always plays second, from the top of his pile, and never scores."],
  ]);

  title('Scoring');
  if (rascal) {
    worth('Hit your bid', '10 per card'); worth('Miss by 1', 'half'); worth('Miss by 2 or more', '0');
    if (o.cannonball) { worth('Cannonball, hit your bid', '15 per card'); worth('Cannonball, any miss', '0'); }
  } else {
    worth('Hit a bid of 1 or more', '+20 per trick'); worth('Miss it', '−10 per trick off');
    worth('Bid zero, win none', '+10 per card'); worth('Bid zero, win any', '−10 per card');
  }

  title('Bonuses');
  para(rascal ? `Hit your bid to get them in full. ${o.cannonball ? 'With Grapeshot, miss' : 'Miss'} by 1 to get half.` : 'You only get these if you hit your bid.');
  for (const [, label, each] of Game.BONUSES) worth(label, '+' + each);
  if (o.loot) {
    worth('Loot alliance', `+${Game.LOOT} each`);
    para("Win another player's Loot and you're allies. You each score it only if you both hit your bids. The player who won the Loot enters it.");
  }

  if (o.pirates) {
    title('Pirate abilities');
    para('Win a trick with one of these pirates, then use the ability right away.');
    points([
      ["Rosie D'Laney", 'choose who leads the next trick.'],
      ['Bendt the Bandit', 'draw 2 cards, then discard 2.'],
      ['Rascal of Roatan', 'bet 0, 10 or 20 points that you\'ll hit your bid.'],
      ['Juanita Jade', "look through the cards that weren't dealt."],
      ['Harry the Giant', 'change your bid by 1, or leave it.'],
    ]);
  }
  $('rulesBody').replaceChildren(...out);
}

function drawDealer(s) {
  $('dealLabel').textContent = s.phase === 'lobby' ? 'First dealer' : s.phase === 'roundEnd' ? 'Next dealer' : 'Dealer';
  // Rebuild the menu only when the players change, so it doesn't close while someone is using it.
  const key = s.players.map(p => p.id).join();
  if ($('dealer').dataset.key !== key) {
    $('dealer').dataset.key = key;
    $('dealer').replaceChildren(...s.players.map(p => { const o = el('option', p.id === s.me ? 'You' : p.name); o.value = p.id; return o; }));
  }
  $('dealer').value = s.dealer;
}

function render() {
  const s = state;
  if (!s) return;
  const me = s.players.find(p => p.id === s.me);
  // Close a form that no longer applies, such as when the host scores the round.
  if (draft && (draft.key !== `${s.gameId}/${s.round}/${s.phase}` || !s.players.some(p => p.id === draft.id))) { draft = null; $('entry').close(); }
  if ($('sheet').open) drawSheet();
  if ($('rules').open) drawRules();
  drawPlayers(s);
  $('dealBox').hidden = !editing; if (editing) drawDealer(s);
  const undo = s.host === s.me && (s.canUndo || ['play', 'roundEnd', 'over'].includes(s.phase));
  if (!drawShell(s, { title: s.phase === 'over' ? 'Final scores' : `Round ${s.round} of ${s.rounds}`, undo, sheet: s.players.some(p => p.results.length) })) return;
  $('cards').textContent = s.cards;
  $('myBid').textContent = me.bid == null ? '–' : bidNow(s, me);
  $('mine').textContent = num(me.score);
  const text = news(s, me);
  if ($('news').textContent !== text) $('news').textContent = text;
  drawControls(s, me);
}

$('pad').onclick = e => { const n = e.target.dataset.n; if (n != null) { pick.bid = Number(n); render(); } };
$('shots').onclick = e => { const shot = e.target.dataset.shot; if (shot) { pick.shot = shot; render(); } };
$('main').onclick = () => {
  const me = state.players.find(p => p.id === state.me);
  if (state.phase === 'bid' && !me.hasBid) act('bid', { round: state.round, bid: pick.bid, shot: pick.shot });
  else openEntry(me.id);
};
$('score').onclick = () => act('finish');
$('entryPad').onclick = e => { const n = e.target.dataset.n; if (n != null) { draft.number = Number(n); drawEntry(); } };
$('entrySave').onclick = () => {
  const { id, number, bidding, key, ...rest } = draft, round = state.round;
  // Bonuses tapped in before the number changed to a miss don't count.
  if (!bidding) { const keeps = keepsNow(state, state.players.find(p => p.id === id)); if (!keeps) for (const [b] of Game.BONUSES) rest[b] = 0; if (keeps < 1) rest.loot = {}; }
  draft = null; $('entry').close();
  act(bidding ? 'bid' : 'enter', { ...rest, id, round, [bidding ? 'bid' : 'tricks']: number });
};
$('entry').onclose = () => { draft = null; };
$('openRules').onclick = () => { drawRules(); $('rules').showModal(); $('rules').scrollTop = 0; };
$('openSheet').onclick = () => { $('sheet').showModal(); drawSheet(); };

const CHECKS = ['cannonball', 'kraken', 'whale', 'loot', 'pirates'];
$('length').append(...Object.entries(Game.LENGTHS).map(([key, l]) => { const o = el('option', l.name); o.value = key; return o; }));
function drawSetup() {
  $('lengthAbout').textContent = Game.LENGTHS[$('length').value].about + '.';
  $('customBox').hidden = $('length').value !== 'custom';
  $('cannonBox').hidden = $('scoring').value !== 'rascal';
}
$('length').onchange = $('scoring').onchange = drawSetup;
$('openSetup').onclick = () => {
  const o = state.opts;
  $('length').value = o.length; $('scoring').value = o.scoring; $('custom').value = o.custom.join(', ');
  for (const c of CHECKS) $(c).checked = o[c];
  drawSetup(); $('setup').showModal(); $('setup').scrollTop = 0;
};
$('setupForm').onsubmit = e => {
  e.preventDefault();
  const custom = $('custom').value.split(/[^0-9]+/).filter(Boolean).map(Number);
  const opts = { length: $('length').value, scoring: $('scoring').value, custom };
  for (const c of CHECKS) opts[c] = $(c).checked;
  if (act('setup', opts)) $('setup').close();
};
$('next').onclick = () => act('next');
let undoTap = 0;
$('undo').onclick = () => {
  const back = state.phase === 'bid' && state.players.some(p => p.hasBid);
  if ((back || state.phase === 'play') && Date.now() - undoTap > 3500) {
    undoTap = Date.now();
    if (back) return showError(`Tap Undo again to go back to round ${state.round - 1}. New bids are cleared.`);
    return showError('Tap Undo again to clear this round and have everyone bid again.');
  }
  undoTap = 0; $('err').hidden = true;
  act('undo');
};
$('dealer').onchange = () => act('deal', { id: $('dealer').value });

boot();
