const VERSION = '18, Dec 26, 2026';   // set when publishing
// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const MAX_PLAYERS = 8;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const upTo = (n, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => from + i);
const twice = list => list.flatMap(n => [n, n]);

const LENGTHS = {
  standard: { name: 'Standard', about: '10 rounds, 1 card up to 10', cards: upTo(10) },
  even: { name: 'Even Keeled', about: '10 rounds, two each of 2, 4, 6, 8 and 10 cards', cards: twice([2, 4, 6, 8, 10]) },
  brawl: { name: 'Skip to the Brawl', about: '5 rounds, 6 cards up to 10', cards: upTo(10, 6) },
  swift: { name: 'Swift-n-Salty Skirmish', about: '5 rounds of 5 cards', cards: Array(5).fill(5) },
  broadside: { name: 'Broadside Barrage', about: '10 rounds of 10 cards', cards: Array(10).fill(10) },
  whirlpool: { name: 'Whirlpool', about: '10 rounds, two each of 9, 7, 5, 3 and 1 cards', cards: twice([9, 7, 5, 3, 1]) },
  bedtime: { name: 'Past Your Bedtime', about: '1 round of 1 card', cards: [1] },
  custom: { name: 'Custom', about: 'You choose the cards for each round' },
};
const DEFAULTS = { length: 'standard', custom: [], scoring: 'skull', cannonball: false, pirates: false, kraken: false, whale: false, loot: false };

// Bonus captures: key, label, points each, most that exist in the deck.
const BONUSES = [
  ['colour14', 'Yellow, purple or green 14', 10, 3],
  ['black14', 'Black 14', 20, 1],
  ['mermaid', 'Mermaid taken by a Pirate', 20, 2],
  ['pirate', 'Pirate taken by the Skull King', 30, 6], // five Pirates plus the Tigress
  ['king', 'Skull King taken by a Mermaid', 40, 1],
];
const LOOT = 20;

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const clamp = (value, max) => Math.min(max, Math.max(0, Number.isInteger(value) ? value : 0));

const plan = opts => opts.length === 'custom' ? opts.custom : LENGTHS[opts.length].cards;
const active = room => room.players.filter(p => !p.out);
const total = p => p.results.reduce((sum, r) => sum + r.points, 0);

// Deal fewer cards when the deck can't cover everyone. With two players, a third hand goes to Graybeard's ghost.
function cardsFor(opts, round, players) {
  const deck = 70 + (opts.kraken ? 1 : 0) + (opts.whale ? 1 : 0) + (opts.loot ? 2 : 0);
  return Math.min(plan(opts)[round - 1], Math.floor(deck / (players === 2 ? 3 : players)));
}

const finalBid = (bid, entry, cards) => Math.min(cards, Math.max(0, bid + (entry.harry || 0)));

// How much of the bonuses someone keeps: all of them, half, or none. Loot needs all.
function keeps(opts, cards, bid, shot, entry) {
  const off = Math.abs(finalBid(bid, entry, cards) - entry.tricks);
  return !off ? 1 : opts.scoring === 'rascal' && off === 1 && shot !== 'cannonball' ? 0.5 : 0;
}

// lootHits: alliances where both players hit their bids.
function points(opts, cards, bid, shot, entry, lootHits = 0) {
  const target = finalBid(bid, entry, cards), off = Math.abs(target - entry.tricks), exact = off === 0;
  const captures = entry.tricks ? BONUSES.reduce((sum, [key, , each]) => sum + entry[key] * each, 0) : 0;
  let score;
  if (opts.scoring === 'rascal') {
    const share = keeps(opts, cards, bid, shot, entry);
    score = (cards * (shot === 'cannonball' ? 15 : 10) + captures) * share;
  } else if (exact) score = (target ? 20 * target : 10 * cards) + captures;
  else score = target ? -10 * off : -10 * cards;
  return score + (exact ? lootHits * LOOT : 0) + (exact ? 1 : -1) * entry.wager;
}

function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  return name;
}

function join(room, rawName, noPhone = false) {
  const name = cleanName(rawName);
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  // Someone who joins mid-round sits out until the next deal.
  const player = { id: newId(), token: newId(), name, online: true, noPhone, out: midRound(room), bid: null, shot: null, entry: null, results: [] };
  room.players.push(player);
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = {
    code, phase: 'lobby', opts: { ...DEFAULTS }, round: 0, cards: 0, dealer: null, nextDealer: null, hold: false,
    players: [], host: null, peerToken: newId(), gameId: newId(),
  };
  room.host = join(room, name).id;
  return room;
}

// Who deals the next round: the host's pick, or else the seat after the last dealer.
function upNext(room) {
  if (room.players.some(p => p.id === room.nextDealer)) return room.nextDealer;
  const seat = room.players.findIndex(p => p.id === room.dealer);
  return room.players[(seat + 1) % room.players.length].id;
}

const midRound = room => room.phase === 'bid' || room.phase === 'play';

function startRound(room) {
  room.dealer = upNext(room);
  room.nextDealer = null;
  room.phase = 'bid'; room.round++; room.hold = false;
  for (const p of room.players) Object.assign(p, { out: false, bid: null, shot: null, entry: null });
  room.cards = cardsFor(room.opts, room.round, room.players.length);
}

// Things that can't be right about what people entered.
function problems(room) {
  const players = active(room);
  if (!players.length || players.some(p => !p.entry)) return [];
  const sum = key => players.reduce((n, p) => n + p.entry[key], 0), list = [];
  const tricks = sum('tricks'), { kraken, whale } = room.opts;
  // The Kraken and White Whale can each destroy a trick, and Graybeard can win some in a two-player game.
  const least = players.length === 2 ? 0 : room.cards - (kraken ? 1 : 0) - (whale ? 1 : 0);
  if (tricks > room.cards || tricks < least) list.push(`Tricks add up to ${tricks}, but there were ${room.cards}.`);
  for (const [key, label, , max] of BONUSES) if (sum(key) > max) list.push(`Too many claimed: ${label}.`);
  if (players.reduce((n, p) => n + Object.values(p.entry.loot).reduce((a, b) => a + b, 0), 0) > 2) list.push('Too many Loot alliances.');
  if (players.filter(p => p.entry.wager).length > 1) list.push('Only one player can bet with Rascal.');
  if (players.filter(p => p.entry.harry).length > 1) list.push('Only one player can use Harry.');
  return list;
}

function finish(room) {
  const players = active(room), hit = p => finalBid(p.bid, p.entry, room.cards) === p.entry.tricks;
  const allies = new Map(players.map(p => [p.id, 0]));
  for (const p of players) for (const [id, count] of Object.entries(p.entry.loot)) {
    const other = players.find(x => x.id === id);
    if (other && hit(p) && hit(other)) for (const ally of [p, other]) allies.set(ally.id, allies.get(ally.id) + count);
  }
  for (const p of players) p.results.push({
    round: room.round, cards: room.cards, bid: finalBid(p.bid, p.entry, room.cards), tricks: p.entry.tricks,
    points: points(room.opts, room.cards, p.bid, p.shot, p.entry, allies.get(p.id)),
  });
  room.hold = false;
  if (room.round >= plan(room.opts).length) { room.phase = 'over'; return; }
  // Straight on to the next round. Keep this one's entries, so the host can reopen it if something was wrong.
  const last = { round: room.round, cards: room.cards, dealer: room.dealer, seats: Object.fromEntries(room.players.map(({ id, out, bid, shot, entry }) => [id, { out, bid, shot, entry }])) };
  startRound(room);
  room.last = last;
}

// Move on by itself once everyone is done.
function advance(room) {
  const players = active(room);
  if (!players.length) return;
  if (room.phase === 'bid' && players.every(p => p.bid != null)) room.phase = 'play';
  else if (room.phase === 'play' && !room.hold && players.every(p => p.entry) && !problems(room).length) finish(room);
}

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');

// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'lobby', "The setup can't change once the game starts.");
    need(Object.hasOwn(LENGTHS, body.length), 'Pick a game length.');
    const custom = (Array.isArray(body.custom) ? body.custom : []).slice(0, 20);
    if (body.length === 'custom') need(custom.length && custom.every(n => Number.isInteger(n) && n >= 1 && n <= 15), 'Enter 1 to 15 cards for each round, like 1, 3, 5, 7.');
    room.opts = {
      length: body.length, custom: body.length === 'custom' ? custom : [], scoring: body.scoring === 'rascal' ? 'rascal' : 'skull',
      cannonball: body.scoring === 'rascal' && body.cannonball === true,
      pirates: body.pirates === true, kraken: body.kraken === true, whale: body.whale === true, loot: body.loot === true,
    };
  },
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.players.length >= 2, 'You need at least two players.');
    startRound(room);
  },
  bid(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(room.phase === 'bid' && body.round === room.round, 'Bidding is closed.');
    need(!p.out, "You're in from the next round.");
    need(Number.isInteger(body.bid) && body.bid >= 0 && body.bid <= room.cards, `Bid from 0 to ${room.cards}.`);
    p.bid = body.bid;
    p.shot = room.opts.cannonball ? (body.shot === 'cannonball' ? 'cannonball' : 'grapeshot') : null;
    advance(room);
  },
  enter(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(room.phase === 'play' && body.round === room.round, 'That round is closed.');
    need(!p.out, "You're in from the next round.");
    need(Number.isInteger(body.tricks) && body.tricks >= 0 && body.tricks <= room.cards, 'Tap how many tricks you won.');
    const entry = { tricks: body.tricks, loot: {}, wager: 0, harry: 0 };
    for (const [key, , , max] of BONUSES) entry[key] = body.tricks ? clamp(body[key], max) : 0;
    if (room.opts.loot && body.tricks) for (const other of active(room)) {
      const count = other.id === p.id ? 0 : clamp(body.loot?.[other.id], 2);
      if (count) entry.loot[other.id] = count;
    }
    if (room.opts.pirates) {
      entry.wager = [10, 20].includes(body.wager) ? body.wager : 0;
      entry.harry = [-1, 1].includes(body.harry) ? body.harry : 0;
    }
    p.entry = entry;
    advance(room);
  },
  finish(room, me) {
    hostOnly(room, me);
    need(room.phase === 'play' && active(room).every(p => p.entry), "Not everyone has entered their tricks.");
    finish(room);
  },
  next(room, me) {
    hostOnly(room, me);
    need(room.phase === 'roundEnd', 'The round is still going.');
    startRound(room);
  },
  undo(room, me) {
    hostOnly(room, me);
    if (room.phase === 'bid') {
      const { last } = room;
      need(last, 'There is nothing to undo.');
      for (const p of room.players) { Object.assign(p, last.seats[p.id] || { out: true, bid: null, shot: null, entry: null }); p.results = p.results.filter(r => r.round !== last.round); }
      Object.assign(room, { round: last.round, cards: last.cards, dealer: last.dealer, nextDealer: room.dealer, last: null, phase: 'play', hold: true });
    } else if (room.phase === 'play') {
      room.phase = 'bid'; room.hold = false;
      for (const p of room.players) Object.assign(p, { bid: null, shot: null, entry: null });
    } else {
      need(room.phase === 'roundEnd' || room.phase === 'over', 'There is nothing to undo.');
      // Reopen the round with everyone's entries kept, and wait for the host to score it again.
      for (const p of room.players) p.results = p.results.filter(r => r.round !== room.round);
      room.phase = 'play'; room.hold = true; room.nextDealer = null;
    }
  },
  add(room, me, body) {
    hostOnly(room, me);
    need(room.phase !== 'over', 'Start a new game first.');
    join(room, body.name, true);
  },
  deal(room, me, body) {
    hostOnly(room, me);
    need(room.players.some(p => p.id === body.id), "That player isn't in the game.");
    // During a round this changes who's dealing now. Otherwise it picks who deals next.
    if (midRound(room)) room.dealer = body.id; else room.nextDealer = body.id;
  },
  move(room, me, body) {
    hostOnly(room, me);
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    // The deal belongs to the seat, so whoever moves into the dealer's spot becomes the dealer.
    const seat = room.players.findIndex(p => p.id === room.dealer), nextSeat = room.players.findIndex(p => p.id === room.nextDealer);
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
    if (seat >= 0) room.dealer = room.players[seat].id;
    if (nextSeat >= 0) room.nextDealer = room.players[nextSeat].id;
  },
  remove(room, me, body) {
    hostOnly(room, me);
    const i = room.players.findIndex(p => p.id === body.id);
    need(i >= 0 && body.id !== me.id, "You can't remove that player.");
    // If the dealer leaves, the deal still passes to the next seat.
    if (room.dealer === body.id) room.dealer = room.players[(i - 1 + room.players.length) % room.players.length].id;
    room.players.splice(i, 1);
    advance(room);
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) Object.assign(p, { out: false, bid: null, shot: null, entry: null, results: [] });
    Object.assign(room, { gameId: newId(), phase: 'lobby', round: 0, cards: 0, dealer: null, nextDealer: null, hold: false, last: null });
  },
};

// What one player may see. Bids stay hidden from everyone, the host included, until they're all in.
function view(room, me) {
  const secret = room.phase === 'bid';
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, round: room.round, rounds: plan(room.opts).length, progress: `round ${room.round} of ${plan(room.opts).length}`, cards: room.cards,
    opts: room.opts, dealer: midRound(room) ? room.dealer : upNext(room), hold: room.hold, canUndo: room.phase === 'bid' && !!room.last, me: me.id, host: room.host,
    problems: room.phase === 'play' ? problems(room) : [],
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, out: p.out, score: total(p), results: p.results,
      hasBid: p.bid != null, bid: secret && p.id !== me.id ? null : p.bid, shot: secret && p.id !== me.id ? null : p.shot, entry: p.entry,
    })),
  };
}

function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

return { create, join, act, view, points, keeps, finalBid, plan, LENGTHS, BONUSES, LOOT, GameError };
})();
