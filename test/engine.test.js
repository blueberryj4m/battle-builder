// Run: node --test test/engine.test.js    Every update has to pass this before it goes live.
// A squad that changes on purpose: BB_UPDATE=1 node --test test/engine.test.js, then read the change in test/expected.json.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const SF = require('./load')(), {made, hero, gear} = require('./saves');
const copy = x => JSON.parse(JSON.stringify(x));
const MODES = [['day', {}], ['mon', {}], ...['Warrior', 'Ranger', 'Warlock'].flatMap(f => [['pvp', {pvpF: f}], ['dk', {dk: f}], ['exp', {expArena: f}]]), ['tri', {tri: 'def'}], ['tri', {tri: 'atk'}]];
const label = (mode, b) => [mode, ...Object.values(b)].join(' ');
function plan(raw, mode, b){ const q = copy(raw); q.mode = mode; q.battle = Object.assign({}, q.battle, b); const p = SF.normProfile(q); return {p, pl: SF.makePlan(p, mode)}; }
const name = mb => mb.m.name, slots = ['weapon', 'gloves', 'armour', 'boots'];

// true whatever the save is
function checkPlan(p, pl, mode, at){
  const heroes = new Set(), pieces = new Set();
  for (const s of pl.squads){
    assert.ok(Number.isFinite(s.r.totalG), at + ': squad rating is a number');
    assert.ok(s.members.length <= 5, at + ': five heroes at most');
    for (const mb of s.members){
      assert.ok(!heroes.has(mb.id), at + ': ' + name(mb) + ' is used once'); heroes.add(mb.id);
      for (const sl of slots){ const g = mb.gear[sl]; if (!g) continue; assert.equal(g.slot, sl, at + ': right slot'); assert.ok(!pieces.has(g.id), at + ': each piece is used once'); pieces.add(g.id); }
      if (mb.core && mb.h.atk > 0 && !SF.atkBad(p, mb.h, mb.m)) assert.ok(mb.core <= mb.h.atk + SF.atkOwn(mb.m, 150, 10), at + ': ' + name(mb) + '’s ATK ' + mb.core + ' from a saved ' + mb.h.atk);
    }
  }
}
// true for any account with a real main squad
function checkSense(p, pl, mode, at){
  const s1 = pl.squads[0]; if (!s1 || mode === 'tri' || pl.c.only) return;
  const fifth = p.heroes.map(h => h.level).sort((a, b) => b - a)[4];
  if (s1.members.length === 5 && fifth >= 60) for (const mb of s1.members) assert.ok(mb.h.level >= .6 * fifth, at + ': ' + name(mb) + ' (Lv ' + mb.h.level + ') is far too low for Squad 1');
  if (!['mon', 'dk'].includes(mode)) return;
  const sword = mb => mb.gear.weapon || {rarity: '', level: -1}, dps = s1.members.filter(mb => mb.m.role === 'DPS');
  const rest = s1.members.filter(mb => mb.m.role !== 'DPS');
  if (dps.some(mb => sword(mb).rarity !== 'UR')) assert.ok(!rest.some(mb => sword(mb).rarity === 'UR'), at + ': orange swords go to damage dealers first');
  if (dps.length){
    const carry = dps.reduce((a, b) => a.core * a.kr >= b.core * b.kr ? a : b), best = p.gear.filter(g => g.slot === 'weapon' && g.rarity === 'UR' && !g.pin).sort((a, b) => b.stars - a.stars || b.level - a.level)[0];
    if (best) assert.equal(sword(carry).rarity, 'UR', at + ': the main carry (' + name(carry) + ') holds an orange sword');
  }
  if (mode !== 'dk' && p.gear.filter(g => g.slot === 'boots' && (g.rarity === 'UR' || g.rarity === 'SSR')).length >= 5)
    assert.ok(!s1.members.some(mb => mb.gear.boots && mb.gear.boots.rarity === 'SR'), at + ': no blue boots against monsters');
}
const expFile = [path.join(__dirname, 'expected.json'), process.env.BB_SAVES && path.join(process.env.BB_SAVES, 'expected.json')];
const expected = expFile.map(f => f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}), seen = [{}, {}];

for (const [id, raw] of Object.entries(made)) test('save ' + id + ': every mode', () => {
  const k = id.startsWith('real:') ? 1 : 0;
  for (const [mode, b] of MODES){
    const at = id + ' / ' + label(mode, b), {p, pl} = plan(raw, mode, b);
    checkPlan(p, pl, mode, at); checkSense(p, pl, mode, at);
    const s1 = pl.squads[0] ? pl.squads[0].members.map(name).sort().join(', ') : '';
    seen[k][at] = s1;
    if (!process.env.BB_UPDATE) assert.equal(s1, expected[k][at], at + ': Squad 1 changed. If that’s on purpose, run with BB_UPDATE=1');
  }
});
// v45: Expedition
test('expedition: only the battlefield’s own heroes, and the best gear goes to them', () => {
  for (const [id, raw] of Object.entries(made)) for (const f of ['Warrior', 'Ranger', 'Warlock']){
    const {p, pl} = plan(raw, 'exp', {expArena: f}), at = id + ' / ' + f, own = p.heroes.filter(h => SF.DB[h.key].faction === f && h.lock !== 'x').length;
    for (const s of pl.squads) for (const mb of s.members) assert.equal(mb.fac, f, at + ': ' + name(mb));
    assert.equal(pl.squads[0].members.length, Math.min(5, own), at + ': nobody who can enter is left out of Squad 1');
  }
  const none = plan(made.strong, 'exp', {expArena: ''}); assert.equal(none.pl.c.only, none.p.focus || 'Warrior', 'starts on the main faction');
});
test('expedition: the level to go for can be finished, and saved clears make it more exact', () => {
  for (const f of ['Warrior', 'Ranger', 'Warlock']) for (let L = 1; L < SF.EXP_MAX; L++) assert.ok(SF.expStage20(f, L + 1).pw >= SF.expStage20(f, L).pw, f + ' ' + L + ': stage 20 never gets easier');
  assert.equal(SF.expBest('Warrior', 0), 0); assert.equal(SF.expBest('Warrior', 1e12), SF.EXP_MAX);
  for (const [id, raw] of Object.entries(made)) for (const f of ['Warrior', 'Ranger', 'Warlock']){
    const at = id + ' / ' + f, run = exped => { const {p, pl} = plan(Object.assign(copy(raw), {exped}), 'exp', {expArena: f}), mine = SF.expMine(p, pl), need = SF.expNeed(p, f, mine); return {p, mine, need, L: SF.expBest(f, mine, need)}; };
    const a = run({}); if (!a.mine) continue; assert.equal(a.need, 1.1, at); if (a.L) assert.ok(a.mine >= 1.09 * SF.expStage20(f, a.L).pw, at + ': 10% ahead at stage 20');
    const up = Math.min(SF.EXP_MAX, a.L + 1), b = run({[f]: {lv: up, at: 1}}); assert.ok(b.L >= a.L && b.need >= .7 && b.need <= 1.1, at + ': a higher clear never lowers it'); if (b.need > .7) assert.ok(b.L >= up, at + ': a cleared level stays within reach');
    if (a.L > 1) assert.equal(run({[f]: {lv: 1, at: 1}}).L, a.L, at + ': an easy clear changes nothing');
    const c = run({[f]: {lv: up, at: 1, pw: 1}}); assert.equal(c.need, .7, at + ': one odd number doesn’t send anyone far too high'); assert.equal(SF.normProfile(copy(c.p)).exped[f].pw, 1, 'kept in the save');
  }
});
// v46: the level a player is stuck on
const stuck = {lv: 20, st: 20, mine: 8000000, enemy: 11000000, mineN: 1500, enemyN: 2200, tier: 8};
test('stuck on a level: every tip adds power, and only for something that can still be done', () => {
  for (const [id, raw] of Object.entries(made)) for (const f of ['Warrior', 'Ranger', 'Warlock']){
    const at = id + ' / ' + f, {p, pl} = plan(raw, 'exp', {expArena: f}), run = x => [...SF.stuckGains(p, pl, Object.assign({f}, stuck, x))], a = run({}), ids = a.map(x => x.id);
    assert.equal(new Set(ids).size, ids.length, at); for (const x of a) assert.ok(Number.isFinite(x.v) && x.v > 0, at + ': ' + x.id);
    if (!pl.squads[0].members.length){ assert.equal(a.length, 0, at); continue; }
    assert.equal(a.find(x => x.id === 'sold').v, 700 * 1065, at + ': 700 more T8s'); assert.ok(!run({mineN: 2200}).some(x => x.id === 'sold'), at + ': nothing to match');
    assert.ok(!run({tier: 10}).some(x => x.id === 'tier'), at + ': no soldiers above the top tier'); assert.equal(run({mine: 0}).length, 0, at);
    if (p.sanct > 0 && pl.squads[0].members.every(mb => mb.h.level >= Math.min(150, p.sanct * 5))) assert.ok(!ids.includes('lv'), at + ': already at the level cap');
  }
});
test('stuck on a level: it isn’t cleared, its real enemy power counts, and taking it out puts the record back', () => {
  const p = SF.normProfile(Object.assign(copy(made.strong), {mode: 'exp', exped: {Warrior: {lv: 20, at: 1}, Ranger: {lv: 9, at: 1}}})), r = p.exped.Warrior;
  SF.stuckSet(p, 'Warrior', stuck); assert.deepEqual([r.lv, r.en[20], r.tr[20], r.stuck.was, p.exped.Ranger.lv], [19, 11000000, 2200, 20, 9]);
  assert.equal(SF.expStage20('Warrior', 20, r).pw, 11000000); assert.equal(SF.expStage20('Warrior', 20).pw, 11119000, 'the table itself stays');
  assert.ok(SF.expStage20('Warrior', 21, r).pw < SF.expStage20('Warrior', 21).pw, 'levels close by move with it'); assert.equal(SF.expStage20('Warrior', 40, r).pw, SF.expStage20('Warrior', 40).pw);
  const again = SF.normProfile(copy(p)).exped.Warrior; assert.deepEqual(copy(again), copy(r), 'kept in the save');
  SF.stuckUndo(r, r.stuck); assert.equal(r.lv, 20);
  SF.stuckSet(p, 'Ranger', Object.assign({}, stuck, {lv: 30, st: 7})); assert.deepEqual([p.exped.Ranger.lv, p.exped.Ranger.en[30]], [9, undefined], 'only stage 20 says anything about the level’s power');
  for (const x of ['x', 5, [], {lv: 'a', mine: -4, tier: 99, enemy: 1e30}]){ const k = SF.normProfile({exped: {Warrior: {stuck: x}}}).exped.Warrior.stuck; if (k) for (const v of Object.values(k)) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1e9); }
});
// v52: the last clear, or up to 2 above it, and no dropping down once a level is started
test('expedition: never sends anyone to a level they can’t pick', () => {
  assert.equal(SF.expFloor({}), 0); assert.equal(SF.expCap({}), SF.EXP_MAX, 'nothing saved: no limit known');
  assert.deepEqual([SF.expFloor({lv: 17}), SF.expCap({lv: 17})], [17, 19]); assert.deepEqual([SF.expFloor({lv: 17, stuck: {lv: 21}}), SF.expCap({lv: 17, stuck: {lv: 21}})], [19, 21], 'being on 21 proves 19 was cleared');
  assert.equal(SF.expCap({lv: SF.EXP_MAX}), SF.EXP_MAX);
  const day = d => Date.UTC(2027, 0, d) + 2 * 36e5, r = d => SF.expRound(day(d));   // 00:00 server time; 3 Jan 2027 is a Sunday
  assert.deepEqual([r(4) === r(3), r(5) === r(3), r(6) === r(5), r(7) === r(5), r(9) === r(7), r(10) === r(7)], [true, false, true, false, true, false], 'rounds start on Sundays, Tuesdays and Thursdays');
  assert.ok(SF.expRound(day(5) - 1) === r(3), 'a minute before reset is still the old round');
  const s22 = SF.expStage20('Ranger', 23, {en: {}, tr: {}}).pw, k = {lv: 22, en: {}, tr: {}, stuck: {lv: 24, st: 16, enemy: s22 * .98, pw: 1e7}};
  assert.deepEqual([22, 23, 24].map(L => SF.expHeld('Ranger', k, 1e7, L)), [false, true, true], 'the fight that stopped you was easier than stage 20 of 23, so 23 isn’t called likely');
  assert.equal(SF.expUnder('Ranger', k, 1e7, 23, 22), 22); assert.equal(SF.expUnder('Ranger', k, 1.06e7, 23, 22), 23, 'stronger since: worth another go');
});
test('a save that was on Alliance Expedition opens on the battlefields', () => {
  const {p, pl} = plan(made.strong, 'exp', {expT: 'ally', buff: ['x']}); assert.ok(pl.squads[0].members.every(mb => mb.fac === pl.c.only)); assert.equal(p.mode, 'exp');
});
// v44: Triangular Arena
test('triangular arena: three even teams to defend, two strong ones and a decoy to attack', () => {
  for (const [id, raw] of Object.entries(made)){
    const free = raw.heroes.filter(h => h.lock !== 'x' && SF.DB[h.key]).length; if (free < 15) continue;
    const def = plan(raw, 'tri', {tri: 'def'}).pl, atk = plan(raw, 'tri', {tri: 'atk'}).pl, rate = pl => pl.squads.map(s => s.r.total);
    for (const [pl, at] of [[def, id + ' defence'], [atk, id + ' attack']]){
      assert.deepEqual([...pl.squads.map(s => s.members.length)], [5, 5, 5], at + ': three full teams');
      const t = [...rate(pl)]; assert.deepEqual(t, [...t].sort((a, b) => b - a), at + ': strongest first');
    }
    // the guides: one of the 3 best tanks in each defending team, the 2 best tanks in different attacking teams
    const might = pl => pl.squads.flatMap(s => s.members).concat(pl.bench).filter(x => x.role === 'Tank' && x.h.lock !== 'x').sort((a, b) => b.base * b.hon - a.base * a.hon).map(x => x.id), team = (pl, t) => pl.where[t] && pl.where[t].sq;
    const t3 = might(def).slice(0, 3), t2 = might(atk).slice(0, 2);
    assert.equal(new Set(t3.map(t => team(def, t))).size, t3.length, id + ': one of the best tanks in each defending team');
    assert.equal(new Set(t2.map(t => team(atk, t))).size, t2.length, id + ': the best tanks split over the attacking teams');
    assert.ok(t2.every(t => team(atk, t) < 2), id + ': no top tank in the decoy');
    const d = rate(def), a = rate(atk);
    assert.ok(d[2] / d[0] > .8, id + ': defending teams are close (' + d.map(Math.round) + ')');
    assert.ok(a[0] * a[1] >= d[0] * d[1] && a[2] <= d[2], id + ': the attacking pair is stronger and the decoy weaker than in defence');
  }
});
test('triangular arena: benched heroes stay out, and a small account still gets teams', () => {
  const raw = copy(made.strong), out = plan(raw, 'tri', {tri: 'def'}).pl.squads[0].members[0].id; raw.heroes.find(h => h.id === out).lock = 'x';
  for (const tri of ['def', 'atk']){
    assert.ok(!plan(raw, 'tri', {tri}).pl.where[out], tri + ': a hero marked Bench isn’t used');
    for (const n of [0, 1, 4, 5, 7, 11, 14]){ const {pl} = plan(Object.assign(copy(made.strong), {heroes: copy(made.strong).heroes.slice(0, n)}), 'tri', {tri}); assert.equal(pl.squads.reduce((t, s) => t + s.members.length, 0), n, tri + ' with ' + n + ' heroes uses them all'); assert.ok(pl.squads.length <= 3); }
  }
});
test('modes from before v44 open on the closest one that’s left, and nothing typed there is lost', () => {
  const old = (mode, battle) => { const q = Object.assign(copy(made.strong), {mode, battle: Object.assign({enemy: [{key: 'marlena', level: 100}], enemyTroops: 5000, bossType: 'abyss', bossF: 'Ranger', expLv: 9}, battle), exped: {Warrior: {lv: 7, st: 20, t: 1}}, fights: [{id: 'f1', mode: 'enemy', ratio: 1.1, res: 'w', t: 1}, {id: 'f2', mode: 'exp', ratio: .9, res: 'l', t: 2}]}); return SF.normProfile(q); };
  for (const [mode, b, now] of [['pvp', {}, 'day'], ['pvp', {pvpF: 'Ranger'}, 'pvp'], ['enemy', {}, 'day'], ['enemy', {pvpF: 'Warlock'}, 'pvp'], ['boss', {}, 'mon'], ['exp', {}, 'exp'], ['mon', {}, 'mon'], ['dk', {}, 'dk'], ['tri', {}, 'tri'], ['?', {}, 'day'], [undefined, {}, 'day']]){
    const p = old(mode, b); assert.equal(p.mode, now, mode + ' ' + JSON.stringify(b)); assert.equal(SF.normProfile(copy(p)).mode, now, 'and stays there');
    assert.deepEqual([p.battle.enemy.length, p.battle.enemyTroops, p.battle.bossF, p.battle.expLv, p.exped.Warrior.lv], [1, 5000, 'Ranger', 9, 7], mode + ': kept'); assert.deepEqual([...p.fights.map(f => f.mode)], ['enemy', 'exp'], mode + ': the fight log keeps its names');
  }
});
test('next focus: its strongest heroes come straight after the main focus, and squads don’t change', () => {
  let seen = 0; const F3 = ['Warrior', 'Ranger', 'Warlock'];
  for (const [id, raw] of Object.entries(made)) for (const focus of F3) for (const focus2 of F3){
    const at = id + ' / ' + focus + ' then ' + focus2, p0 = SF.normProfile(Object.assign(copy(raw), {focus})), p = SF.normProfile(Object.assign(copy(raw), {focus, focus2}));
    if (focus2 === focus){ assert.equal(p.focus2, '', at + ': the next focus can’t be the main one'); continue; }
    assert.equal(p.focus2, focus2, at);
    const pl0 = SF.makePlan(p0, 'day'), pl = SF.makePlan(p, 'day');
    assert.deepEqual(pl.squads.map(s => s.members.map(name)), pl0.squads.map(s => s.members.map(name)), at + ': squads stay the same');
    const mp0 = SF.mainPlan(p0, pl0), mp = SF.mainPlan(p, pl), ones = m => Object.keys(m.tier).filter(k => m.tier[k] === 1).sort();
    assert.deepEqual(ones(mp), ones(mp0), at + ': the main focus still comes first');
    assert.ok(mp.later.length + mp.keep.filter(mb => mb.fac === focus2).length <= 5, at + ': five next-focus heroes at most');
    for (const x of mp.later){ assert.equal(x.m.faction, focus2, at); assert.equal(mp.tier[x.h.id], 2, at); assert.match(SF.mpTag(mp, x.h.id), /^Next focus/, at); }
    for (const mb of mp.keep) assert.equal(mp.tier[mb.id], mb.fac === focus2 ? 2 : 4, at + ': other heroes wait behind the next focus');
    seen += mp.later.length;
    const bp = [...SF.badgePlan(p, pl, 1e9).list.map(x => x.tier)]; assert.deepEqual(bp, [...bp].sort((a, b) => a - b), at + ': badges go main focus, then next focus, then the rest');
    for (const r of ['UR', 'SSR']) assert.ok(new Set(SF.shardPlan(p, pl, r).map(x => x.tier)).size <= 1, at + ': shards go to one group at a time');
    assert.ok(new Set(SF.antiPlan(p, pl).list.map(x => x.tier)).size <= 1, at + ': antitoxin goes to one group at a time');
  }
  assert.ok(seen > 0, 'some save has next-focus heroes');
});
test('expected squads are written when asked', {skip: !process.env.BB_UPDATE}, () => { seen.forEach((o, k) => { if (expFile[k]) fs.writeFileSync(expFile[k], JSON.stringify(o, null, 1) + '\n'); }); });

for (const [id, raw] of Object.entries(made)) test('save ' + id + ': upgrades', () => {
  for (const focus of ['', 'Warrior', 'Ranger', 'Warlock']){
    const q = Object.assign(copy(raw), {focus}), p = SF.normProfile(q), pl = SF.makePlan(p, 'day'), mp = SF.mainPlan(p, pl), at = id + ' / focus ' + focus;
    // "build up X for Y": the same answer with or without the stand-in's saved might history (it was counted twice before v34)
    const q2 = copy(q); q2.heroes.forEach(h => { if (h.power > 0){ const n = p.heroes.find(x => x.id === h.id); h.power = SF.heroPower(n, SF.meta(n)); h.powerAt = {level: h.level, stars: h.stars, sk: h.sk, gear: n.powerAt.gear || 0, gv: 3}; } });
    const p2 = SF.normProfile(q2), next = m => m.next.map(x => x.m.name).join(', ');
    assert.equal(next(mp), next(SF.mainPlan(p2, SF.makePlan(p2, 'day'))), at + ': swap advice');
    const gp = SF.gearPlan(p, pl); let last = -1;
    for (const t of gp.tips){
      assert.ok(t.to > t.from, at + ': levels go up'); assert.ok(t.step >= last, at + ': gear tips follow the guide’s order'); last = t.step;
      assert.ok(t.g.rarity === 'UR' || (t.g.rarity === 'SSR' && t.to <= 10), at + ': purple to Lv 10 at most, no blue');
    }
    const craft = SF.craftPlan(p, pl, mp).map(x => x.step); assert.deepEqual([...craft], [...craft].sort((a, b) => a - b), at + ': craft order');
    SF.badgePlan(p, pl, p.res.badges || 0); SF.shardPlan(p, pl, 'UR'); SF.antiPlan(p, pl);
  }
});

test('a level-up never blows up a saved ATK or might', () => {
  for (const key of Object.keys(SF.DB)) for (const from of [1, 10, 50, 100, 149]) for (const s0 of [0, 5, 10]){
    let prev = 0, prevM = 0;
    for (const to of [from, 13, 60, 120, 150].filter(l => l >= from)){
      const h = hero([key, to, s0, 5, 300000, 9000, {p: from, a: from}]), p = {heroes: [h], gear: []}, m = SF.meta(h);
      if (SF.atkBad(p, h, m) || SF.mightBad(h, m)) continue;
      const a = SF.atkCore(p, h, m).v, w = SF.heroPower(h, m), at = key + ' Lv ' + from + ' to ' + to + ' at ' + s0 + '★';
      assert.ok(a >= prev && a <= 9000 + SF.atkOwn(m, 150, 10), at + ': ATK ' + a); prev = a;
      assert.ok(w >= prevM && w <= 300000 + SF.estPower(Object.assign({}, h), m), at + ': might ' + w); prevM = w;
    }
  }
});
// v52: a Lv 12 hero with might typed in took the place of a Lv 103 damage dealer with none
test('a high-level damage dealer isn’t left out for a low-level hero, with or without numbers typed in', () => {
  const raw = copy(made.strong), at = {p: 1, a: 1}, c0 = 14000, own = (k, l, s) => SF.atkOwn(SF.DB[k], l, s);
  raw.heroes = [['grenwald', 91, 6, 780000], ['ulfrid', 10, 6, 660000], ['stellar', 23, 6, 665000], ['kafa', 12, 7, 661000], ['joker', 105, 0, 680000], ['annie', 103, 0, 655000], ['redlady', 100, 5, 905000], ['cynthia', 100, 5, 885000], ['bell', 135, 9, 1500000]]
    .map(([k, l, s, w]) => hero([k, l, s, 1, w, Math.round(c0 + own(k, l, s)), {p: l, a: l}]));
  for (const typed of [true, false]){
    const save = copy(raw); if (!typed) for (const h of save.heroes) if (h.key === 'annie' || h.key === 'joker') Object.assign(h, {power: 0, powerAt: null, atk: 0, atkAt: null});
    for (const [mode, b] of [['exp', {expArena: 'Warlock'}], ['day', {}], ['pvp', {pvpF: 'Ranger'}]]){
      const {pl} = plan(save, mode, b), sq = k => { const i = pl.squads.findIndex(s => s.members.some(m => m.m.key === k)); return i < 0 ? 9 : i; };
      assert.ok(sq('annie') <= sq('kafa') && sq('joker') <= sq('kafa'), mode + (typed ? ', typed in' : ', no numbers') + ': Annie ' + sq('annie') + ', Joker ' + sq('joker') + ', Kafa ' + sq('kafa'));
    }
    const {pl} = plan(save, 'exp', {expArena: 'Warlock'}), a = pl.squads[0].members.find(m => m.m.key === 'annie');
    if (typed) assert.equal(a.own, 655000, 'the might on screen stays the real one');
  }
  const p = SF.normProfile(copy(raw)); for (const h of p.heroes){ const q = Object.assign({}, h, {atk: 0, atkAt: null}), w = {heroes: p.heroes.map(x => x === h ? q : x), gear: []}, v = SF.atkCore(w, q, SF.meta(q)).v; if (h.level >= 20) assert.ok(Math.abs(v / h.atk - 1) < .02, h.key + ': ATK worked out from the other heroes'); else assert.ok(v <= h.atk * 1.02); }
});
test('numbers that can’t be right aren’t used', () => {
  const raw = copy(made['low-level-annie']), at = k => raw.heroes.find(h => h.key === k);
  const clean = SF.normProfile(raw); for (const h of clean.heroes){ assert.ok(!SF.mightBad(h, SF.meta(h)), h.key + ' might is fine'); assert.ok(!SF.atkBad(clean, h, SF.meta(h)), h.key + ' ATK is fine'); }
  at('stellar').atk = 895000; at('bella').power = 5600000; at('marlena').atk = 2200;
  const p = SF.normProfile(raw), get = k => p.heroes.find(h => h.key === k), bad = k => { const h = get(k), m = SF.meta(h); return [SF.mightBad(h, m), SF.atkBad(p, h, m)]; };
  assert.deepEqual([bad('stellar'), bad('bella'), bad('marlena')], [[false, true], [true, false], [false, true]]);
  assert.ok(SF.atkCore(p, get('stellar')).v < 15000); assert.ok(SF.heroPower(get('bella'), SF.meta(get('bella'))) < 1200000);
  assert.equal(get('stellar').atk, 895000, 'what the player typed is kept');
});
test('numbers saved at Lv 1 for a hero who was already higher move to the hero’s level', () => {
  const raw = copy(made['low-level-annie']), m = raw.heroes.find(h => h.key === 'marlena'); m.atkAt.level = 1; m.powerAt.level = 1;
  const p = SF.normProfile(raw), h = p.heroes.find(x => x.key === 'marlena'); assert.equal(h.atkAt.level, 118); assert.equal(h.powerAt.level, 118); assert.equal(Math.round(SF.atkCore(p, h).v), 22000);
  assert.equal(p.heroes.find(x => x.key === 'annie').atkAt.level, 1, 'a real Lv 1 number stays');
});
test('60 random accounts', () => {
  let x = 7; const rnd = n => (x = (x * 48271) % 2147483647) % n, keys = Object.keys(SF.DB);
  for (let i = 0; i < 60; i++){
    const hs = [...keys].sort(() => rnd(3) - 1).slice(0, 4 + rnd(20)).map(k => hero([k, 1 + rnd(150), rnd(11), 1 + rnd(25), rnd(2) ? 100000 + rnd(1500000) : 0, rnd(2) ? 2000 + rnd(40000) : 0, {p: 1 + rnd(150), a: 1 + rnd(150)}]));
    const g = gear(Array.from({length: rnd(60)}, () => { const r = ['UR', 'SSR', 'SR', 'R'][rnd(4)]; return [slots[rnd(4)], r, rnd(r === 'UR' ? 41 : 16), r === 'UR' ? rnd(4) : 0]; }));
    const [mode, b] = MODES[i % MODES.length], {p, pl} = plan({heroes: hs, gear: g, squadCount: 1 + rnd(4)}, mode, b);
    checkPlan(p, pl, mode, 'random ' + i + ' / ' + label(mode, b));
    const pv = SF.makePlan(p, 'day'); SF.mainPlan(p, pv); SF.gearPlan(p, pv);
  }
});
// v39: upgrades follow Blue's hero and squad guides. These are the guides' own numbers: change them only when a guide changes.
const maxed = (key, o) => { const m = SF.DB[key], h = hero([key, 135, 8, 1, 1e6, 0]); if (m.rarity === 'SR') delete h.sk.pas; return Object.assign(h, o); };
const squad = (keys, o, extra) => { const p = SF.normProfile(Object.assign({id: 'g', name: 'g', heroes: keys.map(k => maxed(k, o)), gear: [], squadCount: 1, battle: {}, mode: 'day', focus: SF.DB[keys[0]].faction}, extra)); return {p, pl: SF.makePlan(p, 'day')}; };
const FIVE = {Warrior: ['marlena', 'daskal', 'zoya', 'harper', 'arthur'], Ranger: ['cynthia', 'redlady', 'louis', 'bell', 'shadow'], Warlock: ['ulfrid', 'annie', 'joker', 'nicole', 'billy']};
test('every hero has their skill names, and every main UR hero has a guide', () => {
  for (const [k, d] of Object.entries(SF.DB)) if (k !== 'claireadv'){ const n = Object.values(d.sk || {}).filter(Boolean); assert.equal(n.length, d.rarity === 'SR' ? 3 : 4, k + ' has skill names'); assert.equal(new Set(n).size, n.length, k); }
  for (const f of Object.keys(FIVE)) for (const k of FIVE[f]) assert.ok(SF.GUIDE[k], k + ' has a guide');
});
test('skill badges: the guides’ order, levels and stops', () => {
  const FIRST = {marlena: 'auto15 act20 ult25 pas25', daskal: 'act10 ult20 pas20', zoya: 'auto15 act20 ult25 pas25', harper: 'act15 ult20 pas20', arthur: 'act10 ult20 pas20', cynthia: 'auto15 act20 ult25 pas20', redlady: 'auto15 act20 ult20 pas20',
    louis: 'act20 ult25 pas20', bell: 'act20 ult20 pas20', shadow: 'act20 ult25 pas15', joker: 'auto15 act25 ult30 pas30', annie: 'auto15 act20 ult25 pas25', nicole: 'act25 ult30 pas30', billy: 'act25 ult30 pas25', ulfrid: 'act20 ult20 pas10', claire: 'auto15 act20 ult20 pas20'};
  for (const [k, want] of Object.entries(FIRST)){
    const lv = {}; for (const [t, to, round] of SF.skillSteps(SF.DB[k])) if (round <= 2) lv[t] = Math.max(lv[t] || 0, to);
    assert.equal(['auto', 'act', 'ult', 'pas'].filter(t => lv[t]).map(t => t + lv[t]).join(' '), want, k);
    const dps = SF.DB[k].role === 'DPS', base = [...SF.skillSteps(SF.DB[k])].filter(x => x[2] === 1);
    assert.equal(base.map(x => x[0] + x[1]).join(' '), SF.DB[k].pri.filter(t => t !== 'auto').map(t => t + (dps ? 15 : 10)).join(' '), k + ': the first levels');
    for (const [t, to] of SF.skillSteps(SF.DB[k])){ if (k === 'ulfrid' && t === 'pas') assert.ok(to <= 15, 'Wolf Bloodline stops at 15'); if (t === 'auto' && SF.DB[k].role !== 'DPS' && k !== 'nicole') assert.ok(to <= 10, k + '’s basic attack stays low'); }
  }
  for (const [f, keys] of Object.entries(FIVE)){
    const {p, pl} = squad(keys), list = SF.badgePlan(p, pl, 1e9).list, first = [...new Set(list.map(x => x.h.key))];
    assert.deepEqual([...first], keys, f + ': build order');
    const at = {}; for (const x of list){ const id = x.h.key + x.t; assert.equal(x.from, at[id] || 1, id + ' goes up without gaps'); assert.ok(x.to <= x.cap, id + ' stays under the star cap'); at[id] = x.to; }
    // the whole squad gets its first levels (15 for damage dealers, 10 for tanks and supports) before anyone goes higher
    const base = x => SF.DB[x.h.key].role === 'DPS' ? 15 : 10, n = list.findIndex(x => x.t === 'auto' || x.to > base(x)); assert.equal(n, keys.length * 3, f + ': first levels first');
    assert.equal(list[n].h.key, keys[0], f + ': then one hero at a time');
    for (const b of [0, 50, 5000, 60000]){ const r = SF.badgePlan(p, pl, b); if (b) assert.ok(r.spent <= b && r.left === b - r.spent, 'never over budget'); assert.equal(r.list[0].h.key, keys[0], f + ': first hero first'); }
  }
});
test('second skills in the 25 Dec guides: Crimson Bloom and Mountain God Wrath', () => {
  for (const k of ['marlena', 'zoya']) assert.equal([...SF.DB[k].pri].join(' '), 'ult act pas auto', k);
});
test('stars: every main hero to 8★ before anyone goes to 10★', () => {
  const {p, pl} = squad(FIVE.Warrior); p.heroes.forEach(h => { h.stars = {marlena: 9, daskal: 8, zoya: 6, harper: 7, arthur: 5}[h.key]; });
  assert.deepEqual([...SF.shardPlan(p, pl, 'UR').map(x => x.h.key)], ['zoya', 'harper', 'arthur', 'marlena', 'daskal']);
});
test('gear: the guides’ order inside a hero', () => {
  const o = k => SF.gearOrd(SF.DB[k]).slice(0, 2).join(' ');
  for (const k of ['marlena', 'zoya', 'cynthia', 'redlady', 'joker', 'annie', 'bell']) assert.equal(o(k), 'weapon gloves', k);
  assert.equal(o('nicole'), 'gloves weapon'); for (const k of ['arthur', 'daskal', 'harper']) assert.equal(o(k), 'boots armour', k); for (const k of ['shadow', 'louis', 'ulfrid', 'billy']) assert.equal(o(k), 'armour boots', k);
});
// The gear upgrade guide of 25 Dec. Each piece is written as "hero slot"; every step below is one line of the guide.
const upgrades = (f, start, next) => {   // follows the app's first suggestion until nothing is left, and lists what it said
  const {p, pl} = squad(FIVE[f], null, {gear: gear(['weapon', 'gloves', 'armour', 'boots'].flatMap(sl => Array.from({length: 5}, () => [sl, 'UR', start])))}), out = [];
  for (let n = 0; n < 400; n++){ const x = next(SF.gearPlan(p, pl)); if (!x) return out; out.push(x); }
  assert.fail(f + ': the gear plan never ends');
};
const GEAR40 = {Warrior: ['marlena weapon', 'zoya weapon', 'daskal boots', 'arthur boots', 'marlena gloves', 'zoya gloves', 'daskal armour', 'arthur armour'],
  Ranger: ['cynthia weapon', 'redlady weapon', 'louis armour', 'louis boots', 'shadow armour', 'shadow boots', 'cynthia gloves', 'redlady gloves'],
  Warlock: ['annie weapon', 'joker weapon', 'ulfrid armour', 'ulfrid boots', 'billy armour', 'billy boots', 'annie gloves', 'joker gloves']};
const HELP = {Warrior: ['harper boots', 'harper armour'], Ranger: ['bell weapon', 'bell gloves'], Warlock: ['nicole gloves', 'nicole weapon']};
test('gear levels: everything to 20, then 40 in the guide’s order, support last, then past 40', () => {
  for (const f of Object.keys(FIVE)){
    const said = upgrades(f, 0, g => { const x = g.tips[0]; if (!x) return null; assert.ok(x.to % 10 === 0 || x.from >= 40, 'steps of 10'); x.g.level = x.to; return [x.mb.m.key + ' ' + x.g.slot, x.to]; });
    const top = lv => said.filter(x => x[1] === lv).map(x => x[0]), last = said.findLastIndex(x => x[1] === 20), first = said.findIndex(x => x[1] === 30);
    assert.ok(last < first, f + ': every piece to 20 before any goes higher');
    for (const lv of [20, 40]){ const t = top(lv); assert.equal(t.length, 20, f); assert.deepEqual(t.slice(0, 8), GEAR40[f], f + ' to ' + lv); assert.deepEqual(t.slice(16, 18), HELP[f], f + ': support last'); }
    assert.ok(said.findIndex(x => x[1] > 40) > said.findLastIndex(x => x[1] === 40), f + ': past 40 only after that'); assert.equal(said.length, 20 * 5);
  }
});
test('gear stars: blueprints in the guide’s order, and the level a star needs', () => {
  for (const f of Object.keys(FIVE)){
    const said = upgrades(f, 40, g => { const b = g.bp; if (!b) return null; assert.equal(b.lv, 0); b.g.stars = b.st + 1; return b.mb.m.key + ' ' + b.g.slot + ' ' + b.g.stars; });
    const [a, b] = GEAR40[f].map(x => x.split(' ')[0]), tanks = GEAR40[f].filter(x => /armour|boots/.test(x)), h = HELP[f][0].split(' ')[0];
    assert.deepEqual(said.slice(0, 10), [a, b].flatMap(k => [k + ' weapon 1', k + ' weapon 2', k + ' gloves 1']).concat([a + ' weapon 3', a + ' weapon 4', b + ' weapon 3', b + ' weapon 4']), f);
    assert.deepEqual(said.slice(10, 18).filter(x => / 2$/.test(x)).map(x => x.slice(0, -2)).sort(), [...tanks].sort(), f + ': then the tanks to 2★');
    assert.deepEqual(said.slice(18, 24), [a, b, h].flatMap(k => [k + ' boots 1', k + ' boots 2']), f + ': then everyone’s boots to 2★, support last');
    assert.equal(said.length, 20 * 4, f + ': every star once');
  }
  const {p, pl} = squad(FIVE.Warrior, null, {gear: gear([['weapon', 'UR', 9]])}), lv = n => { p.gear[0].level = n; return SF.gearPlan(p, pl).bp.lv; };
  assert.deepEqual([lv(9), lv(10)], [10, 0]); p.gear[0].stars = 1; assert.deepEqual([lv(19), lv(20)], [20, 0]);
});
test('Guide tab: Demon King days and positions', () => {
  const h = SF.viewGuide(); assert.match(h, /every day except Sunday/); assert.doesNotMatch(h, /Wednesday and Saturday, 10 solo/); assert.match(h, /Support<br><span class="muted">back, right/);
});
test('saves are never lost or cut', () => {
  assert.equal(SF.LS_KEY, 'squadforge.v1', 'the place saves are kept never changes');
  for (const [id, raw] of Object.entries(made)){
    const q = Object.assign(copy(raw), {somethingNew: {a: 1}}), p = SF.normProfile(q), again = SF.normProfile(copy(p));
    assert.equal(p.heroes.length, q.heroes.length, id); assert.equal(p.gear.length, q.gear.length, id); assert.deepEqual(copy(p.somethingNew), {a: 1}, id);
    for (const k of ['heroes', 'gear']) assert.deepEqual(copy(again[k]), copy(p[k]), id + ': loading twice changes nothing');
    q.heroes.forEach((h, i) => { for (const f of ['level', 'stars', 'power', 'atk']) assert.equal(p.heroes[i][f], h[f], id + ' ' + h.key + ' ' + f); });
  }
});
// v47: Squad 4 (VIP) is the cheapest to upgrade, so the second strongest squad goes there
test('Squad 4 (VIP) goes second, and the heroes in each squad stay the same', () => {
  const nums = (squadCount, sq4) => [...SF.sqNums({squadCount, sq4})];
  assert.deepEqual([nums(4), nums(4, false), nums(3), nums(3, true), nums(2), nums(2, true), nums(1, true), nums(undefined)], [[1, 4, 2, 3], [1, 4, 2, 3], [1, 2, 3], [1, 4, 2], [1, 2], [1, 4], [1], [1, 4, 2, 3]]);
  for (const id of Object.keys(made)) for (const [mode, b] of MODES) for (const n of [2, 3]){
    const at = id + ' / ' + label(mode, b) + ' / ' + n, raw = copy(made[id]); raw.raven = null; raw.heroes.forEach(h => { h.lock = ''; });
    const [a, z] = [false, true].map(sq4 => plan(Object.assign({}, raw, {squadCount: n, sq4}), mode, b)), who = x => x.pl.squads.map(s => s.members.map(name).join()).join(' | ');
    assert.deepEqual(who(z), who(a), at + ': same heroes, strongest first');
    if (mode === 'tri' || a.pl.c.only) continue;
    assert.deepEqual([...z.pl.squads.map(s => s.num)], nums(n, true), at); assert.deepEqual([...a.pl.squads.map(s => s.num)], nums(n), at);
    for (const s of z.pl.squads) for (const mb of s.members) assert.equal(z.pl.where[mb.id].num, s.num, at);
  }
  for (const b of [{tri: 'def'}, {tri: 'atk'}]) assert.deepEqual([...plan(Object.assign({}, made.strong, {squadCount: 4}), 'tri', b).pl.squads.map(s => s.num)], [1, 2, 3], 'arena teams keep their own numbers');
});
test('Squad 4 (VIP): hero locks, epigraph plans and “set up” mean the squad with that number in the game', () => {
  const at = (raw, key) => { const {p, pl} = plan(raw, 'day', {}), h = p.heroes.find(h => h.key === key); return pl.where[h.id]; }, lock = (n, extra) => { const q = Object.assign(copy(made.strong), extra); q.heroes.find(h => h.key === 'stellar').lock = String(n); return at(q, 'stellar'); };
  assert.deepEqual([1, 2, 3, 4].map(n => [lock(n, {squadCount: 4}).num, lock(n, {squadCount: 4}).sq]), [[1, 0], [2, 2], [3, 3], [4, 1]]);
  assert.equal(lock(4, {squadCount: 3, sq4: true}).num, 4); assert.equal(lock(2, {squadCount: 3}).sq, 1);
  const free = at(Object.assign(copy(made.strong), {squadCount: 3}), 'stellar'); assert.equal(JSON.stringify(lock(4, {squadCount: 3})), JSON.stringify(free), 'a lock to a squad you don’t have acts like Auto');
  const vip = {squadCount: 3, sq4: true}; assert.equal(JSON.stringify(lock(3, vip)), JSON.stringify(at(Object.assign(copy(made.strong), vip), 'stellar')), 'the same for Squad 3 when the third squad is Squad 4');
  const epi = sq => { const q = Object.assign(copy(made.strong), {squadCount: 4, raven: {level: 100, power: 0, evolve: 700, gear: {}, plans: [{sq, atk: {r: 'UR', f: 'Warrior', st: 8}, sup: {r: 'UR', f: 'Warrior', st: 8}, ff: {r: 'UR', f: 'Warrior', st: 8}, rp: {r: 'UR', f: 'Warrior', st: 8}}]}}); return [...plan(q, 'day', {}).pl.squads.filter(s => s.r.ep && s.r.ep.E).map(s => s.num)]; };
  for (const n of [1, 2, 3, 4]) assert.ok(epi(n).every(x => x === n), 'plan on Squad ' + n + ' counts there only'); assert.deepEqual([...epi(1)], [1]); assert.deepEqual([...epi(4)], [4]);
  // set up on v46 with the second squad in Squad 2: the only hero swaps are Squads 2, 3 and 4 trading places
  const {p, pl} = plan(Object.assign(copy(made.strong), {squadCount: 4}), 'day', {}); for (const h of p.heroes) h.cur = pl.where[h.id] ? pl.where[h.id].sq : -1;
  const mv = SF.movesOf(p, pl).hm; assert.equal(mv.length, pl.squads.slice(1).reduce((n, s) => n + s.members.length, 0));
  assert.deepEqual([...new Set(mv.map(x => (x.from + 1) + ' to ' + (x.to + 1)))].sort(), ['2 to 4', '3 to 2', '4 to 3'].slice(0, pl.squads.filter(s => s.members.length).length - 1).sort());
});
// v48: with no gear marked as worn, the Everyday plan's gear used to come off every saved ATK and might, whether it was on or not
const geared = {cynthia: [10200, 18, 300000], redlady: [6900, 15, 270000], bell: [3450, 10, 190000], louis: [3450, 10, 190000], shadow: [3450, 10, 190000]};
function readings(on, extra){   // every hero reads as their own part plus 15,000; five of them have gear noted, really on or not
  const raw = Object.assign(copy(made.strong), extra), clean = SF.normProfile(copy(raw)), t = 1.8e12;
  for (const h of raw.heroes){
    const m = SF.DB[h.key], q = clean.heroes.find(x => x.id === h.id), own = SF.atkOwn(SF.meta(q), h.level, h.stars), g = geared[h.key] || [0, 0, 0];
    h.atk = Math.round((own + 15000 + (on ? g[0] : 0)) * (1 + (on ? g[1] : 0) / 100)); h.atkAt = {level: h.level, stars: h.stars, g: {flat: g[0], pct: g[1]}, t: t + (g[0] ? 6e5 : 0)};
    h.power = Math.round(SF.estPower(q, SF.meta(q))) + 40000 + (on ? g[2] : 0); h.powerAt = {level: h.level, stars: h.stars, sk: h.sk, gear: g[2], gv: 3};
  }
  return raw;
}
const core = (p, k) => { const h = p.heroes.find(h => h.key === k); return [Math.round(SF.atkCore(p, h).v), h.powerAt.gear]; };
test('ATK and might saved with no gear on: gear that wasn’t on doesn’t come off', () => {
  const off = SF.normProfile(readings(false)), on = SF.normProfile(readings(true)); assert.ok(SF.gearIsOff(off)); assert.ok(!SF.gearIsOff(on));
  for (const k in geared){
    const o = off.heroes.find(h => h.key === k), w = on.heroes.find(h => h.key === k), [a, g] = core(off, k), [b, gw] = core(on, k);
    assert.equal(a, o.atk, k + ': the ATK is the hero’s own'); assert.equal(g, 0, k); assert.equal(o.atkAt.gq.flat, geared[k][0], k + ': the gear first noted is kept');
    assert.ok(Math.abs(b - a) <= 2, k + ': gear that was on still comes off, ' + b + ' and ' + a); assert.equal(gw, geared[k][2], k); assert.ok(w.atk > o.atk);
    assert.equal(SF.mightFull(off, o), null, k + ': no higher might to save'); assert.equal(SF.heroAtk(off, o, SF.meta(o)).v, o.atk, k);
  }
  for (const p of [off, on]) assert.equal(JSON.stringify(SF.normProfile(copy(p)).heroes), JSON.stringify(p.heroes), 'opening the save again changes nothing');
  const pick = p => SF.makePlan(p, 'dk').squads[0].members.map(name).sort().join(); off.mode = on.mode = 'dk'; assert.equal(pick(off), pick(on), 'the same heroes with or without gear on'); assert.match(pick(off), /Cynthia/);
});
test('ATK and might saved with no gear on: it can be worked out again, and a few numbers aren’t enough', () => {
  // repaired once, then the same heroes are read again with the gear on
  const p = SF.normProfile(readings(false)), w = SF.normProfile(readings(true));
  for (const h of p.heroes) if (geared[h.key]){ const x = w.heroes.find(y => y.id === h.id); Object.assign(h, {atk: x.atk, atkAt: copy(x.atkAt), power: x.power, powerAt: copy(x.powerAt)}); }
  SF.gearOffFix(p); assert.ok(!SF.gearIsOff(p)); for (const k in geared) assert.equal(JSON.stringify(core(p, k)), JSON.stringify(core(w, k)), k);
  // only two heroes saved: nothing to compare with, so the gear comes off as before
  const few = readings(false); few.heroes = few.heroes.filter(h => ['cynthia', 'redlady'].includes(h.key)); const f = SF.normProfile(few);
  for (const h of f.heroes){ assert.equal(h.atkAt.g.flat, geared[h.key][0]); assert.equal(h.powerAt.gear, geared[h.key][2]); }
  // gear on, but the numbers are rough: it has to fit a lot better without the gear before anything changes
  const rough = readings(true), d = [4000, -4000, 3500, -3500, 4000]; Object.keys(geared).forEach((k, i) => { const h = rough.heroes.find(h => h.key === k); h.atk += d[i]; h.power += d[i] * 25; });
  const q = SF.normProfile(rough); for (const k in geared) assert.deepEqual([q.heroes.find(h => h.key === k).atkAt.g.flat, core(q, k)[1]], [geared[k][0], geared[k][2]], k + ': rough numbers');
  // gear marked as worn: a real piece on a hero is never ignored
  const worn = readings(true); worn.gear[0].worn = worn.heroes[0].id; const g = SF.normProfile(worn); assert.ok(!SF.gearIsOff(g)); assert.equal(core(g, 'cynthia')[1], geared.cynthia[2]);
});
test('a Stats screenshot with four empty slots: no gear comes off, and that’s kept', () => {
  const raw = readings(false); for (const h of raw.heroes) if (geared[h.key]){ h.atkAt.g = {flat: 0, pct: 0}; h.atkAt.off = 1; h.powerAt.gear = 0; h.powerAt.off = 1; }
  const p = SF.normProfile(raw); for (const k in geared) assert.deepEqual(core(p, k), [p.heroes.find(h => h.key === k).atk, 0], k);
  assert.ok(p.heroes.filter(h => geared[h.key]).every(h => h.atkAt.off && h.powerAt.off), 'kept in the save'); assert.ok(SF.gearIsOff(SF.normProfile(copy(p)))); assert.equal(SF.mightFull(p, p.heroes[0]), null);
});
test('heroes who lift the squad are always weighed, and there aren’t too many to be quick', () => {
  const raw = copy(made.strong), t = Date.now(); raw.heroes = Object.keys(SF.DB).map(k => hero([k, k === 'harper' ? 100 : 120, 6, k === 'harper' ? 1 : 15, 0, k === 'harper' ? 9000 : 24000])); assert.ok(raw.heroes.length > 25);
  for (const [mode, b, who] of [['dk', {dk: 'Warlock'}, ['harper', 'bell', 'nicole', 'celia', 'claire', 'ash', 'stellar', 'redlady', 'zoya', 'billy']], ['mon', {}, ['harper', 'bell', 'nicole', 'celia', 'claire', 'ash', 'stellar']], ['pvp', {pvpF: 'Warrior'}, ['harper', 'bell', 'nicole']]]){
    const {p, pl} = plan(raw, mode, b), all = p.heroes.map(h => { const m = SF.meta(h); return {h, m, role: m.role, base: h.key === 'harper' ? 1 : 1000, rm: 1, ctr: 1}; }), kept = SF.prefilter(all, pl.c);
    for (const k of who) assert.ok(kept.some(x => x.m.key === k), label(mode, b) + ': ' + k + ' is weighed'); assert.ok(kept.length <= 30, label(mode, b) + ': ' + kept.length);
  }
  assert.ok(Date.now() - t < 6000);
});
// the rallies of 25 and 28 Dec 2026: 1.35B with Cynthia and Harper, 1.03B with Celia in Cynthia's place
if (made['real:blue-376-dec28']) test('real save: the Demon King squad is the one that did the most damage in the game', () => {
  assert.equal(plan(made['real:blue-376-dec28'], 'dk', {dk: 'Warlock'}).pl.squads[0].members.map(name).sort().join(), 'Claire,Cynthia,Harper,Marlena,Zoya');
});
// v49: when orange gloves beat Lv 30 purple ones on monsters
const pair = (rarity, level, stars) => ({id: rarity + level, slot: 'gloves', rarity, level, stars: stars || 0, worn: '', pin: '', fav: {}});
test('purple or orange gloves: the level shown is where the plan itself changes over', () => {
  for (const [id, raw] of Object.entries(made)) for (const [mode, b] of [['dk', {dk: 'Warlock'}], ['mon', {}]]){
    const {pl} = plan(raw, mode, b); if (!pl.squads[0]) continue;
    for (const mb of pl.squads[0].members){
      const at = id + ' / ' + mode + ' / ' + name(mb), sw = SF.gloveSwitch(mb), rest = slots.filter(k => k !== 'gloves').map(k => mb.gear[k]).filter(Boolean), d = g => SF.dkDmg(mb, SF.atkSum([...rest, g])), purple = d(pair('SSR', 30));
      sw.forEach((L, st) => { if (L == null) return assert.ok(d(pair('UR', 44 + 4 * st, st)) <= purple, at); assert.ok(d(pair('UR', L, st)) > purple, at + ' ' + st + '★ at Lv ' + L); if (L) assert.ok(d(pair('UR', L - 1, st)) <= purple, at + ' ' + st + '★ below Lv ' + L); });
      const n = sw.map(L => L == null ? 99 : L); assert.ok(n[0] >= n[1] && n[1] >= n[2], at + ': stars never make it later, ' + n);
      const strong = SF.gloveSwitch(Object.assign({}, mb, {core: mb.core * 1.5})).map(L => L == null ? 99 : L); assert.ok(strong.every((L, i) => L >= n[i]), at + ': more ATK never makes it earlier');
    }
  }
  // one hero, one purple and one orange pair: the Demon King plan puts on the one the numbers say
  for (const L of [10, 20, 30, 40, 44]) for (const st of [0, 1, 2]){
    const raw = Object.assign(copy(made.strong), {gear: [pair('SSR', 30), pair('UR', L, st)]}); raw.heroes = raw.heroes.filter(h => h.key === 'cynthia');
    const mb = plan(raw, 'dk', {dk: 'Warrior'}).pl.squads[0].members[0], sw = SF.gloveSwitch(mb)[st]; assert.equal(mb.gear.gloves.rarity, sw != null && L >= sw ? 'UR' : 'SSR', 'Lv ' + L + ' ' + st + '★, switch at ' + sw);
  }
});
test('a hero added twice fills one place in the plans, and both copies stay in the save', () => {
  for (const mode of ['day', 'dk', 'mon', 'tri']){
    const p = copy(made.strong), h = p.heroes[0]; p.heroes.push(Object.assign(copy(h), {id: 'twin', power: 0, atk: 0, cur: null, powerAt: null, atkAt: null, lock: ''})); if (!(h.power > 0)) h.power = 500000;
    const n = SF.normProfile(p), pl = SF.makePlan(n, mode); assert.equal(n.heroes.length, p.heroes.length); assert.deepEqual(copy(SF.twins(n)), {twin: h.id});
    for (const s of pl.squads) for (const x of s.members) assert.notEqual(x.id, 'twin', mode);
  }
  assert.deepEqual(copy(SF.twins(SF.normProfile(copy(made.strong)))), {});
});
test('purple or orange gloves: the table is the one on the Demon Blight guide, and team bonuses against monsters don’t move it', () => {
  assert.deepEqual(copy(SF.gloveTable().map(([k, l]) => [k, ...l])), [[30, 31, 21, 12], [45, 41, 30, 25], [60, 44, 38, 31]]);
  for (const mb of plan(made.strong, 'dk', {dk: 'Warlock'}).pl.squads[0].members) assert.deepEqual([...SF.gloveSwitch(mb)], [...SF.gloveSwitch(Object.assign({}, mb, {monS: mb.monS + 20}))], name(mb));
});
// v51: what the tracker fills in besides levels, stars and Honor
const T1 = 1798600000, hand = (o) => Object.assign({uid: '9', srv: '1', name: 'Test', at: 1, sanc: 28, sq: [[1, [['Arthur', 118, 40], ['Marlena', 118, 35], ['Harper', 117, 30], ['Claire', 114, 50], ['Bella', 94, 30]]], [4, [['Lucius', 80, 35]]]],
  st: [[1, 9000000, 1800, 1850, [[9, 1500], [8, 300]], T1], [4, 900000, 300, 320, [[8, 300]], T1 - 9e5]]}, o || {});
const link = (raw, a) => { const p = SF.normProfile(copy(raw)); SF.bhqApply(p, a); return p; };
test('from the tracker: soldiers, Sanctuary level and squads fill in, and numbers typed by hand stay', () => {
  const p = link(made['low-level-annie'], hand()); assert.deepEqual(copy(p.troops), [{tier: 9, count: 1500}, {tier: 8, count: 600}]); assert.equal(p.sanct, 28); assert.ok(p.extraLead > 0 && p.extraLead < 200, 'extra ' + p.extraLead);
  SF.bhqApply(p, hand({at: 2, sanc: 27, st: [[1, 9100000, 1800, 1850, [[9, 1800]], T1 + 9]]})); assert.deepEqual(copy(p.troops), [{tier: 9, count: 1800}], 'its own numbers get replaced'); assert.equal(p.sanct, 28, 'never lower');
  p.troops = [{tier: 10, count: 5}]; p.extraLead = 33; SF.bhqApply(p, hand({at: 3})); assert.deepEqual(copy(p.troops), [{tier: 10, count: 5}]); assert.equal(p.extraLead, 33);
  const old = link(made['low-level-annie'], hand({st: undefined, sanc: undefined})); assert.deepEqual([copy(old.troops), old.sanct, SF.gameSqs(old).length], [[], 0, 0], 'an older hand-off changes nothing');
  for (const bad of [[null], [[1]], [['x', 'y', {}, [], 'z', 'q']], [[1, -5, 1e99, NaN, [[99, -1], null], T1]], 'nope', {}]) assert.doesNotThrow(() => { const q = link(made['low-level-annie'], hand({st: bad, sanc: 'x'})); SF.powCheck(q); SF.movesOf(q, SF.makePlan(q, 'day')); });
  assert.deepEqual(copy(SF.normProfile(copy(p)).trk), copy(p.trk), 'a backup keeps it');
  // Blue's private copy can't see Blue's HQ, so her refresh leaves today's events in the save itself
  const day = new Date(Date.now() - 72e5).toISOString().slice(0, 10), names = q => copy(SF.evToday(q).filter(e => e.m !== 'dk').map(e => e.t)); assert.deepEqual(names(p), []);
  p.trk.ev = {[day]: ['tri', 'nonsense', 'thief']}; assert.deepEqual(names(SF.normProfile(copy(p))), ['Triangular Arena', 'Thief Hunt']); for (const bad of [7, 'x', [], {[day]: 'tri'}]){ p.trk.ev = bad; assert.deepEqual(names(p), []); }
});
test('from the tracker: swaps are against the squads in the game, until you set them up after it saw them', () => {
  const p = link(made['low-level-annie'], hand()), id = k => p.heroes.find(h => h.key === k).id, m = () => SF.gameCur(p).m;
  assert.deepEqual([m()[id('arthur')], m()[id('lucius')], m()[id('stellar')]], [0, 3, -1]);
  p.heroes.forEach(h => { h.cur = h.key === 'stellar' ? 0 : -1; }); p.setup = true; assert.deepEqual([m()[id('arthur')], m()[id('stellar')]], [0, -1], 'the tracker knows better than an old setup');
  p.setupAt = (T1 + 60) * 1000; assert.deepEqual([m()[id('arthur')], m()[id('stellar')]], [-1, 0], 'set up after the tracker saw it');
  SF.bhqApply(p, hand({at: 2, st: [[1, 9000000, 1800, 1850, [[9, 1800]], T1 + 3600]]})); assert.deepEqual([m()[id('arthur')], m()[id('stellar')]], [0, -1], 'the tracker saw it again');
  const pl = SF.makePlan(p, 'day'), mv = SF.movesOf(p, pl); assert.ok(mv.hm.length > 0); for (const x of mv.hm) assert.equal(x.to, pl.where[x.h.id] ? pl.where[x.h.id].num - 1 : -1);
  const plain = SF.normProfile(copy(made['low-level-annie'])); assert.equal(SF.movesOf(plain, SF.makePlan(plain, 'day')).hm.length, 0, 'nothing known, nothing to swap');
});
test('squad power check: names a squad that grew more than the numbers explain, and stays quiet when they do', () => {
  const p = link(made['low-level-annie'], hand()); assert.deepEqual(copy(SF.powCheck(p)), [], 'first time: nothing to compare with');
  const at = (pow, o) => { const q = SF.normProfile(copy(p)); SF.bhqApply(q, hand(Object.assign({at: 2, st: [[1, pow, 1800, 1850, [[9, 1500], [8, 300]], T1 + 9]]}, o))); return q; };
  assert.deepEqual(copy(SF.powCheck(at(9200000))), [], 'a small rise'); const x = SF.powCheck(at(9900000)); assert.deepEqual([x.length, x[0].n, x[0].k], [1, 1, 'up']); assert.ok(x[0].v > 8e5);
  const lv = at(9900000, {sq: [[1, [['Arthur', 130, 40], ['Marlena', 118, 35], ['Harper', 117, 30], ['Claire', 114, 50], ['Bella', 94, 30]]]]}), y = SF.powCheck(lv); assert.ok(!y.length || y[0].v < x[0].v, 'levels explain part of it'); if (y.length) assert.deepEqual(y[0].ids.map(id => lv.heroes.find(h => h.id === id).key), ['arthur'], 'the hero whose might was saved before the levels');
  const fixed = at(9900000); fixed.heroes.find(h => h.key === 'arthur').power += 9e5; assert.deepEqual(copy(SF.powCheck(fixed)), [], 'quiet again once a number is changed');
  const over = SF.powCheck(at(3000000)); assert.deepEqual([over.length, over[0].k, over[0].ids.length], [1, 'over', 2]);
  for (const [id, raw] of Object.entries(made)) assert.doesNotThrow(() => SF.powCheck(SF.normProfile(copy(raw))), id);
});
test('purple gloves kept in the bag: World monsters names who would hit harder, and the plan stays the same', () => {
  const raw = Object.assign(copy(made.strong), {bagBP: true, gear: [pair('SSR', 30), Object.assign(pair('SSR', 30), {id: 'b'}), pair('SSR', 1), pair('UR', 5), Object.assign(pair('UR', 44, 2), {id: 'c'})]});
  const {p, pl} = plan(raw, 'mon', {}), who = [...SF.glovesInBag(p, pl)], dps = pl.squads[0].members.filter(mb => mb.role === 'DPS');
  assert.ok(who.length > 0 && who.length <= 2, 'only the two good pairs count: ' + who); for (const n of who){ const mb = dps.find(mb => name(mb) === n); assert.ok(mb, n + ' is a damage dealer in Squad 1'); assert.ok(!mb.gear.gloves || mb.gear.gloves.level < 44); }
  assert.ok(pl.squads.every(s => s.members.every(mb => !mb.gear.gloves || mb.gear.gloves.rarity !== 'SSR')), 'they stay in the bag');
  assert.deepEqual([...SF.glovesInBag(Object.assign({}, p, {bagBP: false}), pl)], [], 'only with the switch on');
  const bare = Object.assign(copy(raw), {gear: [pair('SSR', 30)]}), one = plan(bare, 'mon', {}); assert.ok(one.pl.squads[0].members.filter(mb => mb.role === 'DPS').length > 1); assert.equal(SF.glovesInBag(one.p, one.pl).length, 1, 'one pair is for one hero');
  const off = plan(Object.assign(copy(raw), {bagBP: false}), 'mon', {}); assert.deepEqual([...SF.glovesInBag(off.p, off.pl)], []); assert.ok(off.pl.squads[0].members.some(mb => mb.gear.gloves && mb.gear.gloves.rarity === 'SSR'));
  const worn = plan(Object.assign(copy(raw), {gear: raw.gear.map(g => g.rarity === 'SSR' ? Object.assign({}, g, {pin: 'h_arthur'}) : g)}), 'mon', {}); assert.deepEqual([...SF.glovesInBag(worn.p, worn.pl)], [], 'a pair set to another hero isn’t spare');
  assert.deepEqual([...SF.glovesInBag(...Object.values(plan(raw, 'dk', {dk: 'Warrior'})))], [], 'the Demon King plan already uses them');
});
test('update note: version, and every line in every language', () => {
  const c = SF.CHANGES[0]; assert.equal(c.v, SF.APP_VERSION);
  for (const lang of Object.keys(SF.I18N)) for (const t of [...c.items, ...(c.you ? ['👉 ' + c.you] : [])]) assert.ok(SF.I18N[lang][t], lang + ': ' + t.slice(0, 60));
});
test('sync.json holds only save ids, hero names, levels, star steps, Hall of Honor, squad power, soldiers and Sanctuary level', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sync.json'), 'utf8')), names = new Set(Object.values(SF.DB).map(d => d.name));
  assert.deepEqual(Object.keys(d), ['v', 'saves']); assert.equal(d.v, 1);
  for (const [id, a] of Object.entries(d.saves)){
    assert.match(id, /^[a-z0-9]{8,20}$/); assert.deepEqual(Object.keys(a).filter(k => k !== 'sanc' && k !== 'st').sort(), ['at', 'sq', 'srv']);
    if (a.sanc != null) assert.ok(Number.isInteger(a.sanc) && a.sanc >= 0 && a.sanc <= 30); for (const x of a.st || []){ assert.equal(x.length, 6); assert.ok(x.slice(0, 4).every(Number.isInteger) && x[0] >= 1 && x[0] <= 8 && Number.isInteger(x[5])); for (const t of x[4]) assert.ok(t.length === 2 && t.every(Number.isInteger) && t[0] >= 1 && t[0] <= 10); } assert.match(a.srv, /^\d{1,4}$/); assert.ok(a.at > 1.79e9 && a.at < 4e9, 'at is in seconds');
    assert.ok(a.sq.length > 0 && a.sq.length <= 8);
    for (const [n, hs] of a.sq){ assert.ok(String(n).length <= 2 && hs.length <= 5); for (const h of hs){ assert.ok(h.length === 3 || (h.length === 4 && Number.isInteger(h[3]) && h[3] >= 0 && h[3] <= 600), h.join(' ')); assert.ok(names.has(h[0]), h[0]); assert.ok(Number.isInteger(h[1]) && h[1] >= 1 && h[1] <= 150 && Number.isInteger(h[2]) && h[2] >= 0 && h[2] <= 50, h.join(' ')); } }
  }
});
