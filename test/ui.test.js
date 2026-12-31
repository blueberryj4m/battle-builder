// Opens the app in Chrome at phone sizes, in every language, and taps through every tab and mode.
// Run: node --test test/ui.test.js    (needs playwright; on GitHub it uses playwright-core with the Chrome that's there)
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const {made} = require('./saves'), URL = 'file://' + (process.env.BB_FILE || path.join(__dirname, '..', 'index.html'));
let b; test.before(async () => { b = await pw.chromium.launch(process.env.CI ? {channel: 'chrome'} : {}); }); test.after(() => b.close());

async function open(t, save, width, lang, url = URL){
  const c = await b.newContext({viewport: {width, height: 800}, isMobile: true}), pg = await c.newPage(), errs = [];
  t.after(() => c.close());
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
  await pg.addInitScript(([p, lang]) => { if (!localStorage.getItem('squadforge.v1')) localStorage.setItem('squadforge.v1', JSON.stringify({v: 1, cur: p.id, active: p.id, profiles: {[p.id]: p}})); localStorage.setItem('bbb.lang', lang); }, [save, lang]);
  await pg.goto(url); await pg.waitForSelector('[data-act="tab"]');
  const act = async (a, v) => { assert.ok(await pg.evaluate(([a, v]) => { const e = [...document.querySelectorAll('[data-act="' + a + '"]')].find(e => v == null || e.dataset.v === v); if (e) e.click(); return !!e; }, [a, v]), 'button ' + a + ' ' + (v || '')); await pg.waitForTimeout(60); };
  const set = (a, v) => pg.evaluate(([a, v]) => { const e = document.querySelector('[data-chg="' + a + '"]'); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); }, [a, v]);
  const hero = key => pg.evaluate(key => { const s = JSON.parse(localStorage.getItem('squadforge.v1')); return Object.values(s.profiles)[0].heroes.find(h => h.key === key); }, key);
  return {pg, errs, act, set, hero};
}
for (const width of [320, 390]) for (const lang of ['en', 'ru', 'es', 'ja']) test(width + ' px, ' + lang, async t => {
  for (const id of ['low-level-annie', 'strong', 'beginner']){
    const {pg, errs, act} = await open(t, made[id], width, lang);
    const look = async at => { const [over, len] = await pg.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.body.innerText.length]); assert.ok(over <= 0, at + ': nothing wider than the screen'); assert.ok(len > 200, at + ': not blank'); assert.deepEqual(errs, [], at); };
    for (const v of ['heroes', 'gear', 'grow', 'guide', 'squads']){ await act('tab', v); await look(id + ' ' + v); }
    for (const v of ['day', 'pvp', 'dk', 'mon', 'exp', 'tri']){ await act('mode', v); await look(id + ' ' + v); }
    await act('mode', 'exp'); await act('exp-more'); for (const f of ['Warrior', 'Ranger', 'Warlock']){ await act('exparena', f); await look(id + ' expedition ' + f); } await act('mode', 'tri');
    await act('tri', 'atk'); await look(id + ' tri attack'); await act('mode', 'pvp'); await act('pvpf', 'Ranger'); await look(id + ' pvp vs Ranger');
  }
});
test('back row: the damage dealer the guide builds first stands left, the second in the middle, support right', async t => {
  const BACK = {Warrior: ['Marlena', 'Zoya', 'Harper', 'daskal', 'arthur'], Ranger: ['Cynthia', 'Red Lady', 'Bell', 'louis', 'shadow'], Warlock: ['Annie', 'Joker', 'Nicole', 'ulfrid', 'billy']};
  for (const [f, five] of Object.entries(BACK)){
    const keys = five.map(n => n.toLowerCase().replace(' ', '')), save = JSON.parse(JSON.stringify(made.strong)), h = save.heroes[0];
    // the second damage dealer is the stronger one here, so only the guide's order can put them in the middle
    Object.assign(save, {id: f, name: f, focus: f, squadCount: 1, heroes: keys.map((k, i) => Object.assign(JSON.parse(JSON.stringify(h)), {id: 'h_' + k, key: k, level: 100, power: i === 1 ? 900000 : 700000, powerAt: null, atk: 0, atkAt: null}))});
    const {pg, errs} = await open(t, save, 390, 'en');
    assert.deepEqual((await pg.evaluate(() => [...document.querySelector('section.board').querySelectorAll('.tok .tn')].map(e => e.innerText.replace(/\s+/g, ' ').trim()))).slice(2), five.slice(0, 3).map((n, i) => '1-' + (i + 3) + n), f); assert.deepEqual(errs, []);
  }
});
test('adding a hero: might and ATK typed before the level belong to the level picked', async t => {
  const {errs, act, set, hero} = await open(t, made['low-level-annie'], 390, 'en');
  await act('tab', 'heroes'); await act('hero-add'); await act('pick', 'joker');
  await set('d-atk', '9000'); await set('d-pow', '300000'); await set('d-lvset', '60'); await act('d-star', '4');
  await new Promise(r => setTimeout(r, 500));
  const h = await hero('joker'); assert.deepEqual([h.level, h.atkAt.level, h.atkAt.stars, h.powerAt.level, h.powerAt.stars], [60, 60, 4, 60, 4]); assert.deepEqual(errs, []);
});
test('a number that can’t be right shows a warning and stays as typed', async t => {
  const save = JSON.parse(JSON.stringify(made['low-level-annie'])); save.heroes.find(h => h.key === 'stellar').atk = 895000;
  const {pg, errs, act, hero} = await open(t, save, 320, 'en');
  await act('tab', 'squads'); assert.match(await pg.evaluate(() => document.body.innerText), /Stellar’s ATK \(895,000\) looks wrong/);
  await act('tab', 'heroes'); assert.match(await pg.evaluate(() => document.body.innerText), /Check ATK/);
  assert.equal((await hero('stellar')).atk, 895000); assert.deepEqual(errs, []);
});
test('the warning is there in every language', async t => {
  const save = JSON.parse(JSON.stringify(made['low-level-annie'])); save.heroes.find(h => h.key === 'stellar').atk = 895000;
  for (const lang of ['ru', 'es', 'ja']){
    const {pg, act} = await open(t, save, 320, lang); await act('tab', 'squads'); await act('hero-edit');
    assert.doesNotMatch(await pg.evaluate(() => document.body.innerText), /looks wrong|Check it/, lang);
  }
});
test('old ATK: a tag on the hero, and one reminder after two weeks', async t => {
  const day = 864e5, save = days => { const s = JSON.parse(JSON.stringify(made['low-level-annie'])), m = s.heroes.find(h => h.key === 'marlena'); s.heroes.forEach(h => { if (h.atkAt) h.atkAt.t = Date.now() - days * day; }); m.atkAt.level = 110; s.mode = 'dk'; return s; };
  const body = pg => pg.evaluate(() => document.body.innerText), ask = /levelled up since you saved their ATK:\s*Marlena/;
  const a = await open(t, save(10), 320, 'en'); await a.act('tab', 'squads'); assert.doesNotMatch(await body(a.pg), ask, 'not in the first two weeks');
  await a.act('tab', 'heroes'); assert.equal(await a.pg.evaluate(() => [...document.querySelectorAll('.warnchip')].filter(e => e.textContent === 'Check ATK').length), 2, 'a tag on Marlena and Annie only');
  const b2 = await open(t, save(15), 320, 'en'); await b2.act('tab', 'squads'); assert.match(await body(b2.pg), ask);
  assert.ok(await b2.pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await b2.act('atk-later'); assert.doesNotMatch(await body(b2.pg), ask); await b2.act('tab', 'heroes'); assert.doesNotMatch(await body(b2.pg), ask); await b2.pg.waitForTimeout(400);
  assert.ok(await b2.pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].atkAsk > 0)); assert.deepEqual([...a.errs, ...b2.errs], []);
});
test('a save that fills in from the tracker says what to add and what comes by itself', async t => {
  for (const lang of ['en', 'ru', 'es', 'ja']){
    const save = JSON.parse(JSON.stringify(made['low-level-annie'])); save.trk = {uid: '1', srv: '1', name: 'Test', at: 1}; save.heroes[0].sk.act = null;
    const {pg, errs, act} = await open(t, save, 320, lang); await act('tab', 'heroes');
    const list = await pg.evaluate(() => [...document.querySelectorAll('.trkl li')].map(e => e.innerText.trim()));
    if (lang === 'en') assert.deepEqual(list, ['Skills 1 hero to add', 'Might done', 'ATK 1 hero to add', 'Gear done', 'Raven optional']);
    else assert.doesNotMatch(list.join(' '), /to add|done|optional|Skills|Might|Gear|Raven/, lang);
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errs, []);
  }
});
// The app at its own address, with this sync.json next to it (null: the file can't be reached)
const SITE = 'https://blueberryj4m.github.io/battle-builder/';
async function openSite(t, saves, file, lang = 'en'){
  const c = await b.newContext({viewport: {width: 320, height: 800}, isMobile: true}), pg = await c.newPage(), errs = [], state = {file};
  t.after(() => c.close()); pg.on('pageerror', e => errs.push(e.message));
  await c.route('**/*', r => { const u = r.request().url();
    if (/sync\.json/.test(u)) return state.file ? r.fulfill({contentType: 'application/json', body: JSON.stringify(state.file)}) : r.abort();
    return u.split(/[?#]/)[0] === SITE ? r.fulfill({contentType: 'text/html', body: require('fs').readFileSync(process.env.BB_FILE || path.join(__dirname, '..', 'index.html'), 'utf8')}) : r.fulfill({status: 404, body: ''}); });
  await pg.addInitScript(([list, lang]) => { if (!localStorage.getItem('squadforge.v1')) localStorage.setItem('squadforge.v1', JSON.stringify({v: 1, cur: list[0].id, active: list[0].id, profiles: Object.fromEntries(list.map(p => [p.id, p]))})); localStorage.setItem('bbb.lang', lang); }, [saves, lang]);
  const go = async () => { await pg.goto(SITE); await pg.waitForSelector('[data-act="tab"]'); await pg.waitForTimeout(500); };
  const act = async (a, v) => { assert.ok(await pg.evaluate(([a, v]) => { const e = [...document.querySelectorAll('[data-act="' + a + '"]')].find(e => v == null || e.dataset.v === v); if (e) e.click(); return !!e; }, [a, v]), 'button ' + a); await pg.waitForTimeout(500); };
  const get = id => pg.evaluate(id => JSON.parse(localStorage.getItem('squadforge.v1')).profiles[id], id), body = () => pg.evaluate(() => document.body.innerText);
  await go(); return {pg, errs, state, go, act, get, body};
}
const copy = o => JSON.parse(JSON.stringify(o)), T0 = 1798000000;
const sync = (id, at, heroes) => ({v: 1, saves: {[id]: {srv: '1', at, sq: [['1', heroes]]}}});
const lv = (p, k) => { const h = p.heroes.find(h => h.key === k); return h && [h.level, h.stars]; };
test('a linked save fills in from sync.json when the app opens, and nothing typed gets lowered', async t => {
  const mine = copy(made['low-level-annie']), other = Object.assign(copy(made['low-level-annie']), {id: 'someone-else'});
  const {errs, state, go, act, get, body} = await openSite(t, [mine, other], sync(mine.id, T0, [['Arthur', 121, 45], ['Marlena', 100, 10], ['Annie', 30, 25], ['Zoya', 60, 20], ['Not a hero', 150, 50]]));
  let p = await get(mine.id); const was = k => mine.heroes.find(h => h.key === k), now = k => p.heroes.find(h => h.key === k);
  assert.deepEqual([lv(p, 'arthur'), lv(p, 'marlena'), lv(p, 'annie'), lv(p, 'zoya')], [[121, 9], [118, 7], [30, 5], [60, 4]]);
  assert.equal(p.heroes.length, mine.heroes.length + 1); assert.deepEqual([now('annie').atk, now('annie').atkAt.level, now('arthur').power], [was('annie').atk, 1, was('arthur').power], 'typed numbers stay');
  assert.deepEqual([p.gear.length, now('arthur').sk], [mine.gear.length, was('arthur').sk]);
  assert.deepEqual([lv(await get('someone-else'), 'arthur'), !!(await get('someone-else')).trk], [[118, 8], false], 'other saves are left alone');
  await act('tab', 'heroes'); let txt = await body(); assert.match(txt, /Last filled in: \S+/); assert.match(txt, /level and stars yourself: (?!.*(Arthur|Marlena|Annie|Zoya)).*Harper/); assert.doesNotMatch(txt, /\(\)/);
  // the same file again changes nothing; a newer one does
  const rev = p.rev; await go(); assert.equal((await get(mine.id)).rev, rev);
  state.file = sync(mine.id, T0 + 9, [['Arthur', 122, 45]]); await go(); assert.deepEqual(lv(await get(mine.id), 'arthur'), [122, 9]);
  // turned off: it stays off, also when the file is newer. Turned on: it fills in again
  await act('tab', 'heroes'); await act('sync-off'); state.file = sync(mine.id, T0 + 20, [['Arthur', 125, 45]]); await go(); assert.deepEqual(lv(await get(mine.id), 'arthur'), [122, 9]);
  await act('tab', 'heroes'); assert.doesNotMatch(await body(), /from tracker|add this yourself/); await act('sync-on'); assert.deepEqual(lv(await get(mine.id), 'arthur'), [125, 9]); assert.deepEqual(errs, []);
});
test('Hall of Honor fills in too: only ever up, and older files without it change nothing', async t => {
  const mine = copy(made['low-level-annie']); mine.heroes.find(h => h.key === 'marlena').honor = 9;
  const {errs, state, go, act, get, body, pg} = await openSite(t, [mine], sync(mine.id, T0, [['Arthur', 121, 50, 12], ['Marlena', 119, 50, 4], ['Zoya', 60, 20, 'x']]));
  const ho = async k => (await get(mine.id)).heroes.find(h => h.key === k).honor || 0;
  assert.deepEqual([await ho('arthur'), await ho('marlena'), await ho('zoya')], [12, 9, 0]);
  await act('tab', 'heroes'); assert.match(await body(), /Hero level, stars and Hall of Honor/); assert.match(await body(), /Honor 12/);
  await pg.evaluate(() => { const c = [...document.querySelectorAll('[data-act="hero-edit"]')].find(b => /Arthur/.test((b.closest('.hc, .hcard, article, section') || b).textContent)); c.click(); }); await pg.waitForTimeout(150);
  assert.match(await pg.evaluate(() => [...document.querySelectorAll('.lbl')].map(x => x.textContent).find(x => /Honor level/.test(x)) || ''), /from tracker/);
  state.file = sync(mine.id, T0 + 9, [['Arthur', 122, 50]]); await go(); assert.deepEqual([lv(await get(mine.id), 'arthur'), await ho('arthur')], [[122, 10], 12]); assert.deepEqual(errs, []);
});
// What Blue's HQ leaves on the phone (bhq.bb.v1), with the app opened on a set day
async function openHQ(t, save, acc, when, lang = 'en'){
  const c = await b.newContext({viewport: {width: 320, height: 800}, isMobile: true}), pg = await c.newPage(), errs = []; t.after(() => c.close()); pg.on('pageerror', e => errs.push(e.message)); await pg.clock.setFixedTime(new Date(when));
  await c.route('**/*', r => r.request().url().split(/[?#]/)[0] === SITE ? r.fulfill({contentType: 'text/html', body: require('fs').readFileSync(process.env.BB_FILE || path.join(__dirname, '..', 'index.html'), 'utf8')}) : r.fulfill({status: 404, body: ''}));   // at its own address: file pages can read old storage after a reload
  await pg.addInitScript(([p, acc, lang]) => { if (!localStorage.getItem('squadforge.v1')) localStorage.setItem('squadforge.v1', JSON.stringify({v: 1, cur: p.id, active: p.id, profiles: {[p.id]: p}})); localStorage.setItem('bhq.bb.v1', JSON.stringify({v: 1, at: 1, cur: acc.srv, accs: {[acc.srv]: acc}})); localStorage.setItem('bbb.lang', lang); }, [save, acc, lang]);
  const go = async () => { await pg.goto(SITE); await pg.waitForSelector('[data-act="tab"]'); await pg.waitForTimeout(400); }; await go();
  const act = async (a, v) => { assert.ok(await pg.evaluate(([a, v]) => { const e = [...document.querySelectorAll('[data-act="' + a + '"]')].find(e => v == null || e.dataset.v === v); if (e) e.click(); return !!e; }, [a, v]), 'button ' + a + ' ' + (v || '')); await pg.waitForTimeout(400); };
  return {pg, errs, go, act, get: () => pg.evaluate(id => JSON.parse(localStorage.getItem('squadforge.v1')).profiles[id], save.id), body: () => pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')), wide: () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)};
}
const acc = o => Object.assign({uid: '7', srv: '1', name: 'Test', at: 5, sanc: 28, sq: [[1, [['Arthur', 118, 40], ['Marlena', 118, 35], ['Harper', 117, 30], ['Claire', 114, 50], ['Bella', 94, 30]]], [4, [['Lucius', 80, 35]]]], st: [[1, 9000000, 1800, 1850, [[9, 1500], [8, 300]], 1798500000], [4, 900000, 300, 320, [[8, 300]], 1798400000]],
  ev: {'2026-12-30': ['tri', 'thief'], '2027-01-03': [], '2027-01-01': ['constructor', 7, 'thief']}}, o || {}), linked = o => Object.assign(copy(made['low-level-annie']), {evOff: false, mode: 'exp', trk: {uid: '7', srv: '1', name: 'Test', at: 5}}, o || {});
test('opens on today’s event the first time each day, and not again after you pick another plan', async t => {
  const {pg, errs, go, act, get, body} = await openHQ(t, linked(), acc(), '2026-12-30T12:00:00Z'); let p = await get();
  assert.deepEqual([p.mode, p.battle.dk, p.evDay], ['dk', 'Warrior', '2026-12-30']); assert.match(await body(), /On today Warrior Blight ?Triangular Arena ?Thief Hunt ?Opened on this plan because it’s on today/i);
  await act('ev-go', 'mon'); assert.equal((await get()).mode, 'mon'); await act('mode', 'day'); await go(); assert.equal((await get()).mode, 'day', 'the same day it stays where you left it'); assert.doesNotMatch(await body(), /Opened on this plan/);
  await pg.clock.setFixedTime(new Date('2026-12-31T01:30:00Z')); await go(); assert.equal((await get()).mode, 'day', 'a new day starts at 02:00 UTC, the server’s reset'); await pg.clock.setFixedTime(new Date('2026-12-31T02:30:00Z')); await go(); p = await get(); assert.deepEqual([p.mode, p.battle.dk], ['dk', 'Warlock']);
  await pg.clock.setFixedTime(new Date('2027-01-03T12:00:00Z')); await go(); assert.equal((await get()).mode, 'day', 'no Demon Blight on Sundays'); assert.doesNotMatch(await body(), /On today/i);
  await act('mode', 'mon'); await pg.clock.setFixedTime(new Date('2027-01-01T12:00:00Z')); await go(); assert.equal((await get()).mode, 'mon', 'a plan for something that’s on today stays'); assert.deepEqual(errs, []);
  const off = await openHQ(t, linked({evOff: true}), acc(), '2026-12-30T12:00:00Z'); assert.equal((await off.get()).mode, 'exp', 'turned off'); assert.match(await off.body(), /On today/i);
});
test('squads from the game: power, soldiers and swaps on each squad, in every language on a 320 px phone', async t => {
  for (const lang of LANGS4){
    const {pg, errs, act, get, body, wide} = await openHQ(t, linked({evOff: true, mode: 'day', squadCount: 3}), acc(), '2026-12-30T12:00:00Z', lang), p = await get();
    assert.deepEqual([p.troops, p.sanct], [[{tier: 9, count: 1500}, {tier: 8, count: 600}], 28], lang); const g = await pg.evaluate(() => [...document.querySelectorAll('.gsq')].map(e => e.innerText.replace(/\s+/g, ' '))); assert.equal(g.length, 1, lang + ': only squads in the plan the tracker saw'); assert.ok(await wide() <= 0, lang);
    if (lang === 'en'){ assert.match(g[0], /^In the game · 9(\.0+)?M power · 1,800 soldiers T9, T8 · last seen .*(Put in|Same heroes)/); assert.match(await body(), /You have Squad 4 in the game/); assert.match(await body(), /Swaps to make \(\d+\) Compared with your squads in the game/); }
    else { assert.doesNotMatch(g[0], /game|power|soldiers|seen|Put in|Take out|Same/, lang); assert.doesNotMatch(await body(), /You have|Use all|Compared|Swap the|On today|Blight\b(?! day)/, lang); }
    await act('sqn', '4'); assert.equal(await pg.evaluate(() => document.querySelectorAll('.gsq').length), 2, lang); assert.ok(await wide() <= 0, lang);
    await act('barracks'); assert.ok(await pg.evaluate(() => !!document.querySelector('.bhqn .trk')), lang); await act('sheet-close');
    await act('setup-done'); assert.ok(!(await pg.evaluate(() => document.querySelector('.gsq .sw'))), lang + ': no swaps once it’s set up'); assert.deepEqual(errs, [], lang);
  }
});
test('a linked save keeps filling in after a restore, never loses an open edit, and works offline', async t => {
  const mine = Object.assign(copy(made['low-level-annie']), {id: 'new-id', syncKey: 'old-id'});
  const {pg, errs, state, act, get, go} = await openSite(t, [mine], null);
  assert.deepEqual(lv(await get('new-id'), 'arthur'), [118, 8], 'offline: nothing changes');
  await act('tab', 'heroes'); await act('hero-edit'); state.file = sync('old-id', T0, [['Arthur', 121, 40]]);
  await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await pg.waitForTimeout(400);
  assert.ok(await pg.evaluate(() => !!document.querySelector('[data-chg="d-lvset"]')), 'the open hero stays open');
  await go(); assert.deepEqual(lv(await get('new-id'), 'arthur'), [121, 8]); assert.deepEqual(errs, []);
});
test('a save filled by Blue’s HQ isn’t touched by sync.json', async t => {
  const mine = Object.assign(copy(made['low-level-annie']), {trk: {uid: '7', srv: '1', name: 'Test', at: 1}});
  const {get} = await openSite(t, [mine], sync(mine.id, T0, [['Arthur', 121, 45]])); const p = await get(mine.id); assert.deepEqual([lv(p, 'arthur'), p.trk.uid], [[118, 8], '7']);
});
test('a linked save says what to add in every language', async t => {
  for (const lang of ['ru', 'es', 'ja']){
    const mine = copy(made['low-level-annie']), {pg, errs, act} = await openSite(t, [mine], sync(mine.id, T0, [['Arthur', 121, 45]]), lang);
    assert.doesNotMatch(await pg.evaluate(() => document.querySelector('#toast').textContent), /^$|Updated/, lang);
    await act('tab', 'heroes'); const card = () => pg.evaluate(() => document.querySelector('.bhqn').innerText);
    assert.doesNotMatch(await card(), /Last filled|squads|yourself|Stop/, lang); assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await act('sync-off'); assert.doesNotMatch(await card(), /Hero level|Turn/, lang); assert.deepEqual(errs, []);
  }
});
test('#s and a server number opens that server’s save (Blue’s HQ links each alliance to its own save)', async t => {
  const a = Object.assign(JSON.parse(JSON.stringify(made.strong)), {id: 'pa', name: 'Save A', server: '376', updatedAt: 1}), c2 = Object.assign(JSON.parse(JSON.stringify(made['low-level-annie'])), {id: 'pb', name: 'Save B', server: '402', updatedAt: 2});
  const c = await b.newContext({viewport: {width: 390, height: 800}, isMobile: true}), pg = await c.newPage(), errs = []; t.after(() => c.close());
  pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(([a, c2]) => { if (!localStorage.getItem('squadforge.v1')) localStorage.setItem('squadforge.v1', JSON.stringify({appVer: 36, profiles: {pa: a, pb: c2}, order: ['pa', 'pb'], activeId: 'pa', tab: 'squads'})); }, [a, c2]);
  const top = () => pg.evaluate(() => document.querySelector('.prof b').textContent);
  await pg.goto(URL + '#s402'); await pg.waitForSelector('[data-act="tab"]'); assert.equal(await top(), 'Save B', '#s402 opens the 402 save');
  await pg.evaluate(() => { location.hash = 's376'; }); await pg.waitForTimeout(200); assert.equal(await top(), 'Save A', '#s376 opens the 376 save');
  await pg.evaluate(() => { location.hash = 's999'; }); await pg.waitForTimeout(200); assert.equal(await top(), 'Save A', 'a server with no save changes nothing');
  assert.deepEqual(errs, []);
});
test('next focus: picked under Focus faction, saved, cleared when it becomes the main focus, and fits a 320 px phone', async t => {
  for (const lang of ['en', 'ru']){
    const {pg, errs, act} = await open(t, Object.assign(JSON.parse(JSON.stringify(made.strong)), {focus: 'Warrior'}), 320, lang);
    const saved = () => pg.evaluate(() => { const p = Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0]; return [p.focus, p.focus2 || '']; });
    await act('prof-open'); assert.ok(await pg.evaluate(() => !document.querySelector('[data-act="p-focus2"][data-v="Warrior"]')), lang + ': the main focus isn’t offered again');
    await act('p-focus2', 'Warlock'); assert.deepEqual(await saved(), ['Warrior', 'Warlock'], lang);
    assert.ok(await pg.evaluate(() => document.querySelector('[data-act="p-focus2"][data-v="Warlock"]').classList.contains('on')), lang + ': shows as picked');
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ': nothing wider than the screen');
    await act('p-focus', 'Warlock'); assert.deepEqual(await saved(), ['Warlock', ''], lang + ': next focus clears when it becomes the main one');
    await act('p-focus2', 'Ranger'); await act('p-focus2', ''); assert.deepEqual(await saved(), ['Warlock', ''], lang + ': None clears it');
    await act('p-focus', ''); assert.ok(await pg.evaluate(() => !document.querySelector('[data-act="p-focus2"]')), lang + ': no next focus without a main one');
    assert.deepEqual(errs, [], lang);
  }
});

test('Who gets upgrades lists the next focus heroes, and its switch reads plainly (v38)', async t => {
  for (const lang of ['en', 'ru']){
    const sv = Object.assign(JSON.parse(JSON.stringify(made.strong)), {focus: 'Warrior', focus2: 'Warlock'});
    const {pg, errs, act} = await open(t, sv, 320, lang);
    await act('tab', 'grow');
    const card = () => pg.evaluate(() => { const c = [...document.querySelectorAll('section.card')].find(s => s.querySelector('[data-chg="focus-boost"]')); return c ? c.innerText : ''; });
    const txt = await card();
    assert.ok(txt, lang + ': the card is there');
    assert.ok(!/build up Warriors to join/.test(txt), lang + ': no more “build up Warriors to join”');
    if (lang === 'en'){
      assert.match(txt, /Warriors first, including Warriors who could take a spot in your main squad/);
      const SF = require('./load')(), p = SF.normProfile(JSON.parse(JSON.stringify(sv))), later = SF.mainPlan(p, SF.makePlan(p, 'day')).later.map(x => x.m.name);
      assert.ok(later.length, 'the test save has next focus heroes');
      assert.match(txt, /then your next focus, Warlocks/); for (const n of later) assert.ok(txt.includes(n + ' · next focus'), n + ' shows as next focus');
    } else assert.ok(!/Warriors first|next focus, upgrades/.test(txt), 'ru: translated');
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ': nothing wider than the screen');
    assert.deepEqual(errs, [], lang);
  }
});

test('✓ on a suggestion puts it in the save, takes what it used off What you have, and Undo puts it back (v40)', async t => {
  for (const lang of ['en', 'ru']){
    const sv = Object.assign(JSON.parse(JSON.stringify(made.strong)), {focus: 'Warrior'}); sv.res = Object.assign({}, sv.res, {badges: 5000, anti: 50000000, bp: 100});
    const {pg, errs, act} = await open(t, sv, 320, lang);
    await act('tab', 'grow');
    const save = () => pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0]);
    const btns = () => pg.evaluate(() => [...document.querySelectorAll('[data-act="sg-done"]')].map(b => b.dataset.v));
    const all = await btns(), kinds = new Set(all.map(v => v.split('~')[0]));
    assert.ok(kinds.has('sk') && kinds.has('lv') && kinds.has('gl'), lang + ': badges, antitoxin and gear each have a ✓ (' + [...kinds] + ')');
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ': nothing wider than the screen');
    const hint = await pg.evaluate(() => document.body.innerText.includes('Tap ✓ on a suggestion'));
    assert.equal(hint, lang === 'en', lang + ': the how-to line is there in English and translated otherwise');
    // a skill badge
    const sk = all.find(v => v.startsWith('sk~')), [, hid, key, to, , cost] = sk.split('~'), b0 = (await save()).res.badges;
    await act('sg-done', sk);
    let p = await save(), h = p.heroes.find(x => x.id === hid);
    assert.equal(h.sk[key], +to, lang + ': the skill is at its new level');
    assert.equal(p.res.badges, b0 - +cost, lang + ': the badges it used came off');
    assert.ok(await pg.evaluate(() => !!document.querySelector('.banner.undo [data-act="shot-undo"]')), lang + ': Undo shows');
    if (lang === 'en') assert.ok(await pg.evaluate(() => /Done ✓ .+’s skill is Lv \d+/.test(document.querySelector('.banner.undo').innerText)), 'en: says what was done');
    else assert.ok(await pg.evaluate(() => !/Done ✓/.test(document.querySelector('.banner.undo').innerText)), lang + ': translated');
    await act('shot-undo');
    p = await save(); h = p.heroes.find(x => x.id === hid);
    assert.notEqual(h.sk[key], +to, lang + ': Undo puts the skill back'); assert.equal(p.res.badges, b0, lang + ': and the badges');
    // antitoxin and a gear level
    const lv = (await btns()).find(v => v.startsWith('lv~')), [, lid, , lto] = lv.split('~'), a0 = (await save()).res.anti;
    await act('sg-done', lv); p = await save();
    assert.equal(p.heroes.find(x => x.id === lid).level, +lto, lang + ': antitoxin: the hero is at the new level'); assert.ok(p.res.anti < a0, lang + ': and the antitoxin came off');
    const gl = (await btns()).find(v => v.startsWith('gl~')), [, gid, , gto] = gl.split('~');
    await act('sg-done', gl); p = await save();
    assert.equal(p.gear.find(x => x.id === gid).level, +gto, lang + ': gear: the piece is at the new level');
    assert.ok((await btns()).length > 0, lang + ': the next suggestions show');
    assert.deepEqual(errs, [], lang);
  }
});

// v44
const LANGS4 = ['en', 'ru', 'es', 'ja'], fresh = (id, o) => Object.assign(copy(made[id]), o);
test('Triangular Arena: Defence and Attack, the decoy, and the way to the guide and back', async t => {
  for (const lang of LANGS4){
    const {pg, errs, act} = await open(t, fresh('strong'), 320, lang), body = () => pg.evaluate(() => document.querySelector('#view').innerText);
    const heroes = () => pg.evaluate(() => [...document.querySelectorAll('section.board')].map(b => b.querySelectorAll('.tok').length));
    assert.deepEqual(await pg.evaluate(() => [...document.querySelectorAll('[data-act="mode"]')].map(e => e.dataset.v)), ['day', 'pvp', 'dk', 'mon', 'exp', 'tri'], 'only these modes');
    assert.ok(await pg.evaluate(() => [...document.querySelectorAll('[data-act="mode"]')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), lang + ': every mode is in view without scrolling sideways');
    await act('mode', 'tri'); assert.deepEqual(await heroes(), [5, 5, 5], lang); const def = await body();
    await act('tri', 'atk'); assert.deepEqual(await heroes(), [5, 5, 5], lang); const atk = await body();
    if (lang === 'en'){ assert.match(def, /as even as possible/); assert.doesNotMatch(def, /Decoy|Squads you can send|Tenacity on/); assert.match(atk, /Decoy: against their strongest team/); }
    else assert.doesNotMatch(def + atk, /Defence|Attack|Decoy|decoy|teams?\b|apart|rating with|Everyday/, lang);
    await act('go-guide', 'g-tri'); await pg.waitForTimeout(200);
    const at = await pg.evaluate(() => [document.querySelector('#g-tri').getBoundingClientRect().top, document.querySelector('#g-tri').innerText]);
    assert.ok(at[0] >= 40 && at[0] < 200, lang + ': the guide opens at the Triangular Arena (' + at[0] + ')'); if (lang !== 'en') assert.doesNotMatch(at[1], /\b(the|your|team|teams|win)\b/i, lang);
    await act('go-tri'); assert.deepEqual(await heroes(), [5, 5, 5], lang); assert.deepEqual(errs, [], lang);
  }
});
// v45
test('Expedition: pick a battlefield, save a clear, and it follows', async t => {
  for (const lang of LANGS4){
    const {pg, errs, act, set} = await open(t, fresh('strong', {focus: 'Ranger'}), 320, lang), body = () => pg.evaluate(() => document.querySelector('#view').innerText), save = () => pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0]);
    const card = () => pg.evaluate(() => document.querySelector('.exp').innerText), go = async () => +(await pg.evaluate(() => document.querySelector('.exgo b').innerText)).match(/\d+/)[0];
    await act('mode', 'exp'); assert.equal(await pg.evaluate(() => document.querySelector('.exr.on').dataset.v), 'Ranger', 'starts on the main faction'); const first = await go(); assert.ok(first > 1, lang);
    await set('exp-best', String(first + 3)); await pg.waitForTimeout(100); assert.equal(await go(), first + 3, lang + ': a saved clear counts'); const s = await save(); assert.equal(s.exped.Ranger.lv, first + 3); assert.ok(s.exped.Ranger.pw > 0);
    await act('exp-more'); await set('exp-lv', '25'); await pg.waitForTimeout(100); await set('exp-tr', '1500'); await pg.waitForTimeout(100); assert.equal((await save()).exped.Ranger.tr[25], 1500); assert.match(await card(), /1,500/); const solo = await card();
    await act('exparena', 'Warrior'); assert.equal((await save()).battle.expArena, 'Warrior');
    if (lang !== 'en') assert.doesNotMatch(solo, /\b(the|your|level|stage|troops|heroes|squad|camps|battlefields?|expedition)\b/i, lang);
    await act('go-guide', 'g-exp'); await pg.waitForTimeout(200); const [y, text] = await pg.evaluate(() => [document.querySelector('#g-exp').getBoundingClientRect().top, document.querySelector('#g-exp').innerText]);
    assert.ok(y >= 40 && y < 200, lang + ': the guide opens at Expedition (' + y + ')'); if (lang !== 'en') assert.doesNotMatch(text, /\b(the|your|level|stage|camps)\b/i, lang);
    await act('go-exp'); assert.match(await body(), /\S/); assert.ok(await pg.evaluate(() => !!document.querySelector('.exp')), lang); assert.deepEqual(errs, [], lang);
  }
});
// v46
const pickFile = async (pg, file) => { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => document.querySelector('[data-act="stk-pick"]').click())]); await fc.setFiles(file); };
test('Expedition: stuck on a level, typed in or from a screenshot', async t => {
  const blank = {name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')};
  for (const lang of LANGS4){
    const {pg, errs, act} = await open(t, fresh('strong', {mode: 'exp', battle: {expArena: 'Ranger'}, exped: {Ranger: {lv: 12, at: 1}}}), 320, lang), save = () => pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].exped.Ranger);
    const set = async (k, v) => { await pg.evaluate(([k, v]) => { const e = document.querySelector('[data-chg="stk"][data-k="' + k + '"]'); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); }, [k, v]); await pg.waitForTimeout(60); };
    const text = () => pg.evaluate(() => document.querySelector('.exp').innerText), go = async () => +(await pg.evaluate(() => document.querySelector('.exgo b').innerText)).match(/\d+/)[0], fits = async () => assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ': fits'); let all = await text();
    await pickFile(pg, blank); await pg.waitForSelector('[data-act="stk-type"]'); all += await text(); assert.equal((await save()).stuck, null, lang + ': a picture it can’t read changes nothing'); await fits();
    await act('stk-type'); all += await text(); await fits();
    for (const [k, v] of [['lv', '12'], ['mine', '4000000'], ['enemy', '6000000'], ['mineN', '1000'], ['enemyN', '1400'], ['tier', '6']]) await set(k, v);
    const s = await save(); assert.deepEqual([s.lv, s.en[12], s.tr[12], s.stuck.st, s.stuck.tier], [11, 6000000, 1400, 20, 6], lang); assert.equal(await go(), 11, lang + ': one level lower for now'); all += await text(); await fits();
    await act('stk-fix'); assert.ok(!await pg.evaluate(() => document.querySelector('[data-chg="stk"]')), lang + ': the boxes close'); assert.match(await text(), /2(\.0+)?M/, lang + ': the gap');
    await act('exparena', 'Warrior'); assert.ok(!await pg.evaluate(() => document.querySelector('.stk')), lang + ': each battlefield has its own'); await act('exparena', 'Ranger');
    await act('stk-x'); assert.deepEqual([(await save()).lv, (await save()).stuck], [12, null], lang + ': taken out, the record is back');
    if (lang !== 'en') assert.doesNotMatch(all, /\b(the|your|you|level|stage|stuck|soldiers?|screenshot|heroes|gear|enemy)\b/i, lang); assert.deepEqual(errs, [], lang);
  }
});
// v52: the last clear or up to 2 above it, and once a level is started there's no going down until the next round
test('Expedition: shows the levels that can be picked, and what to do when locked in', async t => {
  for (const lang of ['en', 'ru', 'es', 'ja']){
    const at = Date.now(), {pg, errs, act, set} = await open(t, fresh('strong', {mode: 'exp', battle: {expArena: 'Ranger'}, exped: {Ranger: {lv: 17, at}, Warrior: {lv: 17, at, stuck: {lv: 19, st: 4, mine: 5e6, enemy: 9e6, tier: 5, at}}}}), 320, lang);
    const rows = () => pg.evaluate(() => [...[...document.querySelectorAll('.exp table')].pop().rows].slice(1).map(r => parseInt(r.cells[0].innerText.replace(/\D/g, ''), 10))), text = () => pg.evaluate(() => document.querySelector('.exp').innerText), go = () => pg.evaluate(() => +document.querySelector('.exgo b').innerText.match(/\d+/)[0]);
    assert.deepEqual(await rows(), [17, 18, 19], lang); assert.ok([17, 18, 19].includes(await go()), lang);
    if (lang === 'en') assert.match(await text(), /Your choices, at stage 20/i); else assert.doesNotMatch(await text(), /\b(the|your|level|stage|choices|start|cleared|round|pick)\b/i, lang);
    await act('exp-more'); await set('exp-lv', '25'); await pg.waitForTimeout(100); if (lang === 'en') assert.match(await text(), /You can’t pick it yet\. Clear level 23 first\./);
    await act('exparena', 'Warrior'); assert.ok(await go() <= 18, lang); assert.deepEqual(await rows(), [17, 18, 19], lang);
    const odds = () => pg.evaluate(() => [...document.querySelector('.exgo').parentNode.querySelectorAll('.exj')].map(e => e.className.replace('exj ', ''))); assert.equal((await odds()).pop(), 'bad', lang + ': the level you’re stuck on isn’t called likely');
    if (lang === 'en'){ assert.match(await text(), /Next round, go for level 1[78]/); assert.match(await text(), /can’t drop to a lower level/); } else assert.doesNotMatch(await text(), /\b(the|your|level|stage|choices|drop|round|pick)\b/i, lang);
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, lang); assert.deepEqual(errs, []);
  }
});
test('Expedition: “I beat it” saves the level', async t => {
  const {pg, errs, act} = await open(t, fresh('strong', {mode: 'exp', battle: {expArena: 'Ranger'}, exped: {Ranger: {lv: 12, at: 1, stuck: {lv: 13, st: 20, mine: 5e6, enemy: 55e5, tier: 5}}}}), 390, 'en'), save = () => pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].exped.Ranger);
  await act('stk-won'); const s = await save(); assert.deepEqual([s.lv, s.stuck], [13, null]); assert.ok(s.pw > 0); assert.ok(!await pg.evaluate(() => document.querySelector('.stk'))); assert.deepEqual(errs, []);
});
// a real Lineup Setup screenshot is private, so this one only runs where the real saves are: lineup.json = {file: {lv, st, mine, enemy, mineN, enemyN}}
const shots = process.env.BB_SAVES && path.join(process.env.BB_SAVES, 'shots', 'lineup.json');
test('Expedition: a real screenshot is read right', {skip: !(shots && require('fs').existsSync(shots)) && 'no real screenshots here'}, async t => {
  for (const [file, want] of Object.entries(JSON.parse(require('fs').readFileSync(shots, 'utf8')))){
    const {pg, errs} = await open(t, fresh('strong', {mode: 'exp', battle: {expArena: 'Warrior'}}), 390, 'en'); await pickFile(pg, path.join(path.dirname(shots), file)); await pg.waitForSelector('.stk');
    const k = await pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].exped.Warrior.stuck); for (const [n, v] of Object.entries(want)) assert.equal(k[n], v, file + ': ' + n); assert.deepEqual(errs, []);
  }
});
test('PvP asks which faction you’re fighting, and a save from an old mode opens fine', async t => {
  const a = await open(t, fresh('strong'), 320, 'en'), text = pg => pg.evaluate(() => document.querySelector('#view').innerText);
  await a.act('mode', 'pvp'); assert.match(await text(a.pg), /Who are you fighting\?/); assert.deepEqual(await a.pg.evaluate(() => [...document.querySelectorAll('[data-act="pvpf"]')].map(e => e.dataset.v)), ['Warrior', 'Ranger', 'Warlock']);
  await a.act('pvpf', 'Warlock'); assert.match(await text(a.pg), /take 20% less damage/); assert.deepEqual(a.errs, []);
  for (const mode of ['enemy', 'boss', 'exp', 'pvp']){ const o = await open(t, fresh('strong', {mode, battle: {enemy: [{key: 'marlena', level: 100}], bossF: 'Ranger', expLv: 9}}), 320, 'en');
    assert.equal(await o.pg.evaluate(() => document.querySelector('[data-act="mode"][aria-selected="true"]').dataset.v), mode === 'boss' ? 'mon' : mode === 'exp' ? 'exp' : 'day', mode); assert.deepEqual(o.errs, [], mode); }
});
test('Upgrades: a button at the top for each part takes you there, and the arrow brings you back', async t => {
  for (const lang of ['en', 'ru']){
    const {pg, errs, act} = await open(t, fresh('strong', {focus: 'Ranger', raven: {level: 100, power: 3000000}}), 320, lang); await act('tab', 'grow');
    const ids = await pg.evaluate(() => [...document.querySelectorAll('.jt')].map(e => e.dataset.v)); assert.ok(ids.length >= 7 && ids.includes('up-raven'), ids.join());
    assert.ok(await pg.evaluate(() => { const r = [...document.querySelectorAll('.jt')].map(e => e.getBoundingClientRect()); return r.every(x => x.left >= 0 && x.right <= innerWidth && x.bottom < innerHeight / 2); }), lang + ': all of them are at the top of the screen');
    for (const id of ids){
      await act('jump', id); await pg.waitForFunction(id => { const y = document.getElementById(id).getBoundingClientRect().top, o = window.__y; window.__y = y; return o === y; }, id, {polling: 150});
      const [y, bar, end] = await pg.evaluate(id => [document.getElementById(id).getBoundingClientRect().top, document.querySelector('.topbar').getBoundingClientRect().bottom, scrollY + innerHeight >= document.documentElement.scrollHeight - 2], id);
      assert.ok(y >= bar - 1 && (y < bar + 60 || end), lang + ': ' + id + ' is right under the top bar (' + y + ')'); }
    await pg.evaluate(() => document.querySelector('.upb').click()); await pg.waitForFunction(() => scrollY === 0); assert.deepEqual(errs, [], lang);
  }
  const b2 = await open(t, fresh('strong'), 320, 'en'); await b2.act('tab', 'grow'); assert.ok(await b2.pg.evaluate(() => !document.querySelector('[data-v="up-raven"]') && !/Add your Raven/.test(document.querySelector('#view').innerText)), 'no Raven, no Raven part');
});
test('the Raven is optional: No thanks stops the question, and it can still be added', async t => {
  for (const lang of ['en', 'ja']){
    const {pg, errs, act} = await open(t, fresh('strong'), 320, lang); await act('tab', 'heroes'); assert.ok(await pg.evaluate(() => !!document.querySelector('[data-act="raven-no"]')));
    await act('raven-no'); await pg.waitForTimeout(400); assert.ok(await pg.evaluate(() => !document.querySelector('[data-act="raven-no"]') && Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].ravenOff === true));
    await act('raven-open'); assert.ok(await pg.evaluate(() => !!document.querySelector('#sheet, .sheet')), lang + ': the link at the bottom opens it'); assert.deepEqual(errs, [], lang);
  }
});
test('update notes are on the Guide tab only, with a dot until they’re read', async t => {
  const newest = require('./load')().CHANGES[0].items[0], {pg, errs, act} = await open(t, fresh('strong', {seenVer: 43}), 320, 'en'), state = () => pg.evaluate(() => [!!document.querySelector('.news'), !!document.querySelector('.newd')]);
  for (const v of ['squads', 'heroes', 'gear', 'grow']){ await act('tab', v); assert.deepEqual(await state(), [false, true], v); }
  await act('tab', 'guide'); assert.deepEqual(await state(), [true, false]); assert.ok((await pg.evaluate(() => document.querySelector('.news').innerText)).includes(newest), 'the newest note is there');
  await act('tab', 'squads'); assert.deepEqual(await state(), [false, false], 'read'); await pg.waitForTimeout(400);
  assert.ok(await pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0].seenVer >= 44)); assert.deepEqual(errs, []);
});
test('Squad 4 (VIP): it goes second, the switch is saved, and it reads in every language on a 320 px phone', async t => {
  for (const lang of LANGS4){
    const {pg, errs, act, set} = await open(t, fresh('strong', {squadCount: 4}), 320, lang);
    const saved = () => pg.evaluate(() => { const p = Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles)[0]; return [p.squadCount, !!p.sq4]; });
    const shown = () => pg.evaluate(() => [...document.querySelectorAll('section.board .sqn b')].map(e => e.innerText).join(' ')), hint = () => pg.evaluate(() => (document.querySelector('.sq4') || {}).innerText || '');
    const tick = () => pg.evaluate(() => document.querySelector('[data-chg="sq4"]').click()), fits = async at => assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ' ' + at + ': nothing wider than the screen');
    assert.equal(await shown(), '1 4 2 3', lang); assert.match(await hint(), /4.+VIP[\s\S]+3/); if (lang !== 'en') assert.doesNotMatch(await hint(), /Squad|goes second|Pick/, lang); await fits('4 squads');
    assert.ok(await pg.evaluate(() => !document.querySelector('[data-chg="sq4"]')), 'four squads always include Squad 4');
    await act('sqn', '3'); assert.deepEqual([await shown(), await hint(), await saved()], ['1 2 3', '', [3, false]], lang); if (lang !== 'en') assert.doesNotMatch(await pg.evaluate(() => document.querySelector('.tog').innerText), /One of/, lang);
    await tick(); await pg.waitForTimeout(80); assert.deepEqual([await shown(), await saved()], ['1 4 2', [3, true]], lang); assert.doesNotMatch(await hint(), /3/); await fits('3 squads');
    await act('prof-open'); assert.ok(await pg.evaluate(() => document.querySelector('.sheet [data-chg="sq4"], [role="dialog"] [data-chg="sq4"]').checked), lang + ': the save screen shows it too'); await fits('save screen');
    assert.deepEqual(errs, [], lang);
  }
});
test('Squad 4 (VIP): a new save starts on 3 squads and asks', async t => {
  const {pg, errs, act, set} = await open(t, fresh('strong', {}), 390, 'en'); await act('prof-open'); await act('prof-new');
  const on = () => pg.evaluate(() => document.querySelector('[data-act="np-sq"].on').dataset.v); assert.equal(await on(), '3');
  await pg.evaluate(() => { const e = document.querySelector('[data-chg="np-name"], [data-inp="np-name"], input[type="text"]'); e.value = 'Second'; for (const n of ['input', 'change']) e.dispatchEvent(new Event(n, {bubbles: true})); });
  await pg.evaluate(() => document.querySelector('[data-chg="np-sq4"]').click()); await pg.waitForTimeout(60); assert.ok(await pg.evaluate(() => document.querySelector('[data-chg="np-sq4"]').checked)); assert.equal(await on(), '3');
  await act('prof-create'); await pg.waitForTimeout(400);
  assert.deepEqual(await pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('squadforge.v1')).profiles).map(p => [p.name, p.squadCount, !!p.sq4]).pop()), ['Second', 3, true]); assert.deepEqual(errs, []);
});
// v48: a Stats screenshot with four empty slots. The pictures are made up, so the reading is put in by hand.
test('from screenshots: with no gear on, ATK and might are saved as the hero’s own', async t => {
  const fs = require('fs'), os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-')), file = path.join(dir, 'index.html'); t.after(() => fs.rmSync(dir, {recursive: true}));
  const html = fs.readFileSync(process.env.BB_FILE || path.join(__dirname, '..', 'index.html'), 'utf8'), at = 'const S = {pics'; assert.equal(html.split(at).length, 2); fs.writeFileSync(file, html.replace(at, 'const S = globalThis.__S = {redraw: () => renderSheet(), pics'));
  for (const state of ['empty', 'other']){
    const {pg, errs, act, hero} = await open(t, fresh('strong', {}), 390, 'en', 'file://' + file); await act('tab', 'heroes');
    await pg.evaluate(state => {
      const S = globalThis.__S, one = {kind: 'hero', tab: 'stats', name: {key: 'cynthia'}, might: {value: 1610000, commaOK: true, worst: 0}, atk: {value: 41234, commaOK: true, worst: 0}, level: {value: 136}, gear: ['weapon', 'gloves', 'armour', 'boots'].map(slot => ({slot, state})), n: 0, at: 0, url: ''};
      S.shot = {for: '', mode: '', back: '', phase: 'review', results: [one], tog: {}, pick: {}, seen: {}, done: 1, total: 1}; S.sheet = {type: 'shots', k: 'shots'}; S.redraw();
    }, state);
    await act('shot-apply'); await pg.waitForTimeout(400);
    const h = await hero('cynthia'); assert.deepEqual([h.level, h.atk, h.power], [136, 41234, 1610000], state);
    if (state === 'empty') assert.deepEqual([h.atkAt.g, h.atkAt.off, h.powerAt.gear, h.powerAt.off], [{flat: 0, pct: 0}, 1, 0, 1]); else assert.ok(!h.atkAt.off && !h.powerAt.off, 'slots that didn’t read prove nothing');
    assert.deepEqual(errs, [], state);
  }
});
test('purple or orange gloves: shown for the Demon King and monsters, in every language on a 320 px phone', async t => {
  const pr = (id, rarity, level, stars) => ({id, slot: 'gloves', rarity, level, stars: stars || 0, worn: '', pin: ''}), gear = [...made.strong.gear.filter(g => g.slot !== 'gloves'), pr('p1', 'SSR', 30), pr('p2', 'SSR', 30), pr('u1', 'UR', 5)];
  for (const lang of LANGS4){
    const {pg, errs, act} = await open(t, fresh('strong', {gear, bagBP: true}), 320, lang), bits = () => pg.evaluate(() => { const g = document.querySelector('.gsw'), s = g.closest('section'), up = g.previousElementSibling; return {rows: [...g.querySelectorAll('tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), cells: [...g.querySelectorAll('td')].map(e => e.innerText), text: [g.querySelector('thead'), up, up.previousElementSibling, up.previousElementSibling.previousElementSibling, g.nextElementSibling, s.querySelector('.gbag')].map(e => e ? e.innerText : '').join(' '), wide: document.documentElement.scrollWidth - innerWidth, cut: g.scrollWidth > g.parentNode.clientWidth}; });
    for (const m of ['dk', 'mon']){
      await act('mode', m); const x = await bits(), at = lang + ' ' + m; assert.equal(x.cells.length, 12, at); if (lang === 'en') assert.deepEqual(x.rows.slice(0, 3), ['30K Lv 31 Lv 21 Any', '45K Lv 41 Lv 30 Lv 25', '60K Lv 44 Lv 38 Lv 31']); assert.ok(x.wide <= 0 && !x.cut, at + ': fits'); assert.equal(/Demon Blight/.test(x.text), m === 'mon', at + ': the bag note is only there for monsters');
      if (lang !== 'en') assert.doesNotMatch(x.text + x.cells.join(), /\b(gloves|orange|purple|levels?|hitter|estimate|bag|with|stars?|never|any|rally)\b/i, at);
    }
    assert.deepEqual(errs, [], lang);
  }
});
