# Neon Rivals — status

Original 3v3 arena brawler. **Not affiliated with Supercell.**

## How to run

```bash
npm install
npm run dev      # Vite dev server
npm run build    # production bundle (tsc + vite)
npm run sim      # headless bot matches, quality gate
```

Open the printed localhost URL. Default UI language is Hebrew (RTL). Toggle in Settings.

## Shipped

- Custom Canvas 2D engine (fixed 60Hz sim, camera, tiles, particles)
- 12 original fighters with unique attack / Super / gadget kits
- 5 modes: Core Rush, Last Squad, Vault Break, Mark Hunt, Control Grid
- 6 named maps: Neon Alley, Circuit Garden, Volt Harbor, Prism Plaza, Rust Canal, Echo Yard
- Walls, bushes (stealth), water/pits (block walk; some shots fly over)
- 3v3 local bots, Easy / Normal / Hard, mode-aware objectives + A* pathing
- Touch joystick + attack/Super/gadget/pin; desktop WASD + mouse + Q/E/F
- Hebrew + English strings, `document.dir` RTL
- Local save: trophies, per-fighter trophy road, chests, power 1–11, pins, profile
- Juice: shake, hit-stop, muzzle flash, damage numbers, KO banner, countdown, synth music/SFX
- Screens: boot, home, fighters, mode/map, match HUD, results, chests, trophy road, settings

## Roster

| Id | Role | Kit |
| --- | --- | --- |
| Spark | Brawler | Energy scatter / overload cone / volt step |
| Needle | Sniper | Charge rail / horizon lance / pulse scope |
| Bulwark | Tank | Riot pulse / aegis wall / brace plate |
| Shade | Ambusher | Night needles / vanish veil / fog cap |
| Beacon | Support | Lumen thread (heal or burn) / sanctuary / core flare |
| Demolition | Artillery | Fuse cans / block buster / trip charge |
| Gale | Controller | Shear burst / cyclone / tailwind |
| Orbit | Controller | Gyro bolts / sky grid / spare sat |
| Ripper | Assassin | Rift cut / blade storm / afterimage |
| Prism | Mage | Refract bounce / spectrum / mirror pane |
| Tectonic | Tank | Slab toss / fault line / uplift |
| Glitch | Assassin | Packet cut / fork decoy / skip-frame blink |

Starters: Spark, Needle, Bulwark. Unlock others via chests (or Settings → debug unlock).

## Sim gate (last run)

120 bot matches (24 per mode) + per-fighter + per-map coverage:

- All matches ended, 0 crashes, 0 NaNs
- ~3.7M damage, 437 KOs
- Objectives progressed on 116/120 (Vault Break 21/24)

## Known issues / later polish

- Bots can still bunch on a lane in chaotic mid-fights
- No online multiplayer (architecture is headless-sim first so a netcode layer can drive the same `Match.step`)
- Free chest timer is 90s so a first session can open one without waiting hours
- Music is a short synthesized loop, not streamed audio
