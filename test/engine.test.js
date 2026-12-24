// Run: node --test test/engine.test.js    Every update has to pass this before it goes live.
// A squad that changes on purpose: BB_UPDATE=1 node --test test/engine.test.js, then read the change in test/expected.json.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const SF = require('./load')(), {made, hero, gear} = require('./saves');
const copy = x => JSON.parse(JSON.stringify(x));
const MODES = [['pvp', {}], ['mon', {}], ['boss', {bossType: 'alliance'}], ...['Warrior', 'Ranger', 'Warlock'].flatMap(f => [['pvp', {pvpF: f}], ['dk', {dk: f}], ['boss', {bossType: 'abyss', bossF: f}], ['exp', {expArena: f}]])];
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
      if (mode === 'exp') assert.equal(mb.m.faction, p.battle.expArena, at + ': only that battlefield’s heroes');
      for (const sl of slots){ const g = mb.gear[sl]; if (!g) continue; assert.equal(g.slot, sl, at + ': right slot'); assert.ok(!pieces.has(g.id), at + ': each piece is used once'); pieces.add(g.id); }
      if (mb.core && mb.h.atk > 0 && !SF.atkBad(p, mb.h, mb.m)) assert.ok(mb.core <= mb.h.atk + SF.atkOwn(mb.m, 150, 10), at + ': ' + name(mb) + '’s ATK ' + mb.core + ' from a saved ' + mb.h.atk);
    }
  }
}
// true for any account with a real main squad
function checkSense(p, pl, mode, at){
  const s1 = pl.squads[0]; if (!s1 || mode === 'exp') return;
  const fifth = p.heroes.map(h => h.level).sort((a, b) => b - a)[4];
  if (s1.members.length === 5 && fifth >= 60) for (const mb of s1.members) assert.ok(mb.h.level >= .6 * fifth, at + ': ' + name(mb) + ' (Lv ' + mb.h.level + ') is far too low for Squad 1');
  if (!['mon', 'boss', 'dk'].includes(mode)) return;
  const sword = mb => mb.gear.weapon || {rarity: '', level: -1}, dps = s1.members.filter(mb => mb.m.role === 'DPS');
  const rest = s1.members.filter(mb => mb.m.role !== 'DPS');
  if (dps.some(mb => sword(mb).rarity !== 'UR')) assert.ok(!rest.some(mb => sword(mb).rarity === 'UR'), at + ': orange swords go to damage dealers first');
  if (dps.length){
    const carry = dps.reduce((a, b) => a.core * a.kr >= b.core * b.kr ? a : b), best = p.gear.filter(g => g.slot === 'weapon' && g.rarity === 'UR' && !g.pin).sort((a, b) => b.stars - a.stars || b.level - a.level)[0];
    if (best) assert.equal(sword(carry).rarity, 'UR', at + ': the main carry (' + name(carry) + ') holds an orange sword');
  }
  if (mode === 'mon' && p.gear.filter(g => g.slot === 'boots' && (g.rarity === 'UR' || g.rarity === 'SSR')).length >= 5)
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
test('next focus: its strongest heroes come straight after the main focus, and squads don’t change', () => {
  let seen = 0; const F3 = ['Warrior', 'Ranger', 'Warlock'];
  for (const [id, raw] of Object.entries(made)) for (const focus of F3) for (const focus2 of F3){
    const at = id + ' / ' + focus + ' then ' + focus2, p0 = SF.normProfile(Object.assign(copy(raw), {focus})), p = SF.normProfile(Object.assign(copy(raw), {focus, focus2}));
    if (focus2 === focus){ assert.equal(p.focus2, '', at + ': the next focus can’t be the main one'); continue; }
    assert.equal(p.focus2, focus2, at);
    const pl0 = SF.makePlan(p0, 'pvp'), pl = SF.makePlan(p, 'pvp');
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
    const q = Object.assign(copy(raw), {focus}), p = SF.normProfile(q), pl = SF.makePlan(p, 'pvp'), mp = SF.mainPlan(p, pl), at = id + ' / focus ' + focus;
    // "build up X for Y": the same answer with or without the stand-in's saved might history (it was counted twice before v34)
    const q2 = copy(q); q2.heroes.forEach(h => { if (h.power > 0){ const n = p.heroes.find(x => x.id === h.id); h.power = SF.heroPower(n, SF.meta(n)); h.powerAt = {level: h.level, stars: h.stars, sk: h.sk, gear: n.powerAt.gear || 0, gv: 3}; } });
    const p2 = SF.normProfile(q2), next = m => m.next.map(x => x.m.name).join(', ');
    assert.equal(next(mp), next(SF.mainPlan(p2, SF.makePlan(p2, 'pvp'))), at + ': swap advice');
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
    const pv = SF.makePlan(p, 'pvp'); SF.mainPlan(p, pv); SF.gearPlan(p, pv);
  }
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
test('update note: version, and every line in every language', () => {
  const c = SF.CHANGES[0]; assert.equal(c.v, SF.APP_VERSION);
  for (const lang of Object.keys(SF.I18N)) for (const t of [...c.items, ...(c.you ? ['👉 ' + c.you] : [])]) assert.ok(SF.I18N[lang][t], lang + ': ' + t.slice(0, 60));
});
test('sync.json holds only save ids, hero names, levels and star steps', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sync.json'), 'utf8')), names = new Set(Object.values(SF.DB).map(d => d.name));
  assert.deepEqual(Object.keys(d), ['v', 'saves']); assert.equal(d.v, 1);
  for (const [id, a] of Object.entries(d.saves)){
    assert.match(id, /^[a-z0-9]{8,20}$/); assert.deepEqual(Object.keys(a).sort(), ['at', 'sq', 'srv']); assert.match(a.srv, /^\d{1,4}$/); assert.ok(a.at > 1.79e9 && a.at < 4e9, 'at is in seconds');
    assert.ok(a.sq.length > 0 && a.sq.length <= 8);
    for (const [n, hs] of a.sq){ assert.ok(String(n).length <= 2 && hs.length <= 5); for (const h of hs){ assert.equal(h.length, 3); assert.ok(names.has(h[0]), h[0]); assert.ok(Number.isInteger(h[1]) && h[1] >= 1 && h[1] <= 150 && Number.isInteger(h[2]) && h[2] >= 0 && h[2] <= 50, h.join(' ')); } }
  }
});
