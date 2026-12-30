// Made-up saves that copy the shape of real ones. Real players' saves never go in this public repository: they are kept
// privately and run through the same tests with BB_SAVES=<folder of .json saves>.
const fs = require('fs'), path = require('path');
const hero = ([key, level, stars, sk, power, atk, at]) => ({id: 'h_' + key, key, level, stars, sk: {auto: sk, act: sk, ult: sk, pas: sk}, power,
  powerAt: power ? {level: at && at.p || level, stars, sk: {auto: sk, act: sk, ult: sk, pas: sk}, gear: 0, gv: 3} : null, atk,
  atkAt: atk ? {level: at && at.a || level, stars, g: {flat: 0, pct: 0}} : null, lock: '', honor: 0});
const gear = list => list.map(([slot, rarity, level, stars], i) => ({id: 'g' + i, slot, rarity, level, stars: stars || 0, worn: '', pin: ''}));
const many = (n, x) => Array.from({length: n}, () => x);
const save = (name, heroes, g, extra) => Object.assign({id: name, name, heroes: heroes.map(hero), gear: gear(g), squadCount: 3, battle: {}, mode: 'pvp', evOff: true}, extra);

const made = {
  // the bug of 24 Dec 2026: Annie's ATK was saved at Lv 1, then she went to Lv 13
  'low-level-annie': save('low-level-annie', [
    ['arthur', 118, 8, 18, 1200000, 12800], ['marlena', 118, 7, 14, 900000, 22000], ['harper', 117, 6, 10, 760000, 19000], ['claire', 114, 10, 18, 900000, 16000], ['celia', 84, 8, 14, 640000, 12000],
    ['bella', 94, 6, 8, 560000, 8400], ['lucius', 80, 7, 8, 530000, 9200], ['stellar', 70, 5, 4, 380000, 8900], ['kesso', 68, 5, 2, 380000, 9200], ['grenwald', 72, 5, 6, 430000, 8300],
    ['shadow', 50, 5, 1, 270000, 0, {p: 1}], ['annie', 13, 5, 1, 255000, 6200, {p: 1, a: 1}]],
    [['weapon', 'UR', 44], ['weapon', 'UR', 40], ['gloves', 'UR', 10], ['armour', 'UR', 20], ['boots', 'UR', 20], ['weapon', 'SSR', 30], ['weapon', 'SSR', 12], ['weapon', 'SSR', 7], ['gloves', 'SSR', 30], ['gloves', 'SSR', 11],
      ...many(4, ['gloves', 'SSR', 6]), ['armour', 'SSR', 30], ['armour', 'SSR', 10], ...many(4, ['armour', 'SSR', 6]), ['boots', 'SSR', 29], ...many(5, ['boots', 'SSR', 6]), ...many(4, ['weapon', 'SSR', 3]), ...many(6, ['boots', 'SR', 0])]),
  // a strong account: two factions near the cap, plenty of orange gear
  strong: save('strong', [
    ['cynthia', 135, 8, 22, 1500000, 38000], ['redlady', 135, 8, 20, 1480000, 39000], ['shadow', 132, 8, 22, 1700000, 26000], ['bell', 134, 8, 18, 1300000, 34000], ['louis', 130, 7, 14, 1200000, 23500],
    ['arthur', 118, 10, 20, 1300000, 25000], ['marlena', 120, 10, 18, 1200000, 37000], ['harper', 115, 8, 14, 1000000, 29000], ['claire', 95, 10, 16, 900000, 22000], ['celia', 92, 8, 14, 800000, 19700],
    ['annie', 100, 5, 6, 700000, 24000, {p: 55}], ['joker', 100, 5, 6, 680000, 21500, {p: 60}], ['stellar', 93, 7, 10, 760000, 18000], ['zoya', 100, 5, 6, 700000, 23000, {p: 55}], ['ash', 90, 9, 12, 780000, 20600], ['daskal', 1, 8, 1, 0, 0]],
    [['weapon', 'UR', 52, 3], ['weapon', 'UR', 40], ['weapon', 'UR', 30], ...many(3, ['weapon', 'UR', 20]), ...many(4, ['weapon', 'UR', 0]), ...many(3, ['gloves', 'UR', 40]), ...many(3, ['gloves', 'UR', 20]), ...many(4, ['gloves', 'SSR', 30]),
      ['armour', 'UR', 40, 1], ...many(6, ['armour', 'UR', 20]), ...many(3, ['armour', 'UR', 0]), ['boots', 'UR', 40], ...many(6, ['boots', 'UR', 20]), ...many(3, ['boots', 'UR', 0]), ...many(5, ['boots', 'SR', 15])], {focus: 'Ranger'}),
  // someone just starting: no might, no ATK, hardly any gear
  beginner: save('beginner', [['claire', 30, 3, 3, 0, 0], ['celia', 28, 3, 3, 0, 0], ['bella', 26, 2, 2, 0, 0], ['robin', 25, 2, 2, 0, 0], ['durant', 22, 2, 2, 0, 0], ['harper', 20, 1, 1, 0, 0], ['ash', 12, 1, 1, 0, 0]],
    [['weapon', 'SSR', 5], ['weapon', 'SR', 3], ['gloves', 'SSR', 2], ['boots', 'SR', 5], ['armour', 'SR', 1]]),
  'one-hero': save('one-hero', [['marlena', 10, 1, 1, 0, 0]], []),
  empty: save('empty', [], [])
};
const dir = process.env.BB_SAVES;
if (dir) for (const f of fs.readdirSync(dir).filter(f => /\.json$/.test(f) && f !== 'expected.json')) made['real:' + f.slice(0, -5)] = Object.assign(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), {evOff: true});
module.exports = {made, hero, gear};
