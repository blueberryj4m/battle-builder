# Blue’s Battle Builder

Squads, gear and upgrade planner for Last Asylum: Plague, by Blue (BlueberryJam).

**Open the app:** https://blueberryj4m.github.io/battle-builder/

- Saves stay on your own device and save by themselves. Nothing is sent to a server.
- On iPhone or iPad, add it to your Home Screen (Share, then Add to Home Screen) so your save is kept for good.
- Moving phones? In the app, tap your save name at the top, then Copy backup code, and paste it on the new phone.

Fan-made planner. Not affiliated with the game’s developer.

## Before an update goes live

The tests in `test/` run by themselves on every pull request, and nothing gets merged while one is red.

- `node --test test/engine.test.js` runs every mode and every upgrade list on a set of saves: no far too low hero in Squad 1, orange swords on the damage dealers, no jumps in might or ATK after a level-up, saves never lost. Squad 1 for every save is written down in `test/expected.json`; if a squad changes on purpose, run it with `BB_UPDATE=1` and check the change.
- `node --test test/ui.test.js` opens the app at phone sizes in every language.
- The saves here are made up. Real players' saves are private: run the same tests on them with `BB_SAVES=<folder>`.
- Found a bug? Add a save or a test that shows it first, then fix it.
