# Ember Coast Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/eint89/ember-coast-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/eint89/ember-coast-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete flight game in the browser, built for the
[make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
Take off from runway 09 on a volcanic island, thread eight amber gates over
the coast, the ridge and the harbour, then bring the aircraft home and land
it — fuel and hull permitting.

## Fly it

Serve `game/` with any static file server and open `index.html` in desktop
Chrome. No build step, no network requests: every pixel and sound is code.

- **Mouse** steers (pitch and bank follow the pointer)
- **W/S or ↑/↓** elevator · **A/D or ←/→** ailerons
- **Shift / Ctrl** throttle · **Space** wheel brake
- **F** flaps · **G** gear · **C** chase/cockpit camera · **P** pause · **M** sound

## What is in the sortie

- A deterministic island: heightfield terrain with a snow-capped ridge,
  farmland patchwork, harbour town, lighthouse and a lit runway with PAPI.
- An honest light-aircraft model: throttle, energy trading, coordinated
  turns, stall with buffet and warning, wind, ground effect on touchdown.
- Eight-gate ring course with centre bonuses, or free flight.
- Lit instruments: speed and altitude tapes, compass ribbon, airspeed,
  artificial horizon, altimeter, heading gyro, moving map, fuel and hull.
- Synthesised sound: engine note tracks RPM, wind tracks airspeed.

## Layout

- `game/src/world.js` — island, course, scenery, missions
- `game/src/flight.js` — flight model
- `game/src/render.js` — 3D painter: terrain, sea, gates, aircraft
- `game/src/hud.js` — instruments, cockpit, title and debrief
- `game/src/audio.js` — WebAudio synthesis
- `game/src/main.js` — states, input, gate detection
- `main.ts` — hand-in: copies `game/` + `screenshots/` to `/output` and
  writes `dossier.json` via `vendor/makefun-game.ts`

MIT licensed. Original names, art and sound throughout.
