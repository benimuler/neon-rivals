/**
 * Headless playtest: hundreds of bot-only matches across all modes.
 * Asserts matches end, scores move, damage happens, no NaNs/crashes.
 */
import { botInput } from "../src/game/bots";
import { FIGHTERS } from "../src/game/fighters";
import { MAPS, mapsForMode, walkable } from "../src/game/maps";
import { gatherSpawns, midPoints } from "../src/game/world";
import { defaultDuration, Match } from "../src/game/match";
import type { BotDiff, InputCmd, ModeId } from "../src/game/types";
import { ALL_FIGHTER_IDS } from "../src/game/types";

const MODES: ModeId[] = ["coreRush", "lastSquad", "vaultBreak", "markHunt", "controlGrid"];
const DIFFS: BotDiff[] = ["easy", "normal", "hard"];

interface Stats {
  matches: number;
  ended: number;
  crashes: number;
  nans: number;
  dmg: number;
  kos: number;
  obj: number;
  byMode: Record<string, { n: number; ends: number; dmg: number; obj: number }>;
}

function emptyStats(): Stats {
  const byMode: Stats["byMode"] = {};
  for (const m of MODES) byMode[m] = { n: 0, ends: 0, dmg: 0, obj: 0 };
  return { matches: 0, ended: 0, crashes: 0, nans: 0, dmg: 0, kos: 0, obj: 0, byMode };
}

function runMatch(mode: ModeId, seed: number, diff: BotDiff, fighters: string[]): Match {
  const maps = mapsForMode(mode);
  const map = maps[seed % maps.length]!;
  const m = new Match({
    mode,
    mapId: map.id,
    playerFighter: fighters[0]!,
    allyFighters: [fighters[1]!, fighters[2]!],
    enemyFighters: [fighters[3]!, fighters[4]!, fighters[5]!],
    difficulty: diff,
    power: 1 + (seed % 11),
    seed,
    aimAssist: true,
    duration: Math.min(48, defaultDuration(mode)),
    headless: true,
  });
  const dt = 1 / 60;
  const maxSteps = Math.ceil((m.cfg.duration + 8) / dt);
  for (let i = 0; i < maxSteps && !m.ended; i++) {
    const inputs = new Map<number, InputCmd>();
    for (const u of m.units) inputs.set(u.id, botInput(m, u, diff));
    m.step(dt, inputs);
    for (const u of m.units) {
      if (!Number.isFinite(u.x) || !Number.isFinite(u.y) || !Number.isFinite(u.hp)) {
        throw new Error(`NaN unit ${u.fighterId} t=${m.time}`);
      }
    }
  }
  return m;
}

function objectiveProgress(m: Match): boolean {
  switch (m.cfg.mode) {
    case "coreRush":
      return m.blueScore + m.redScore > 0 || m.pickups.some((p) => p.carrier >= 0);
    case "vaultBreak":
      return m.vault.hp < m.vault.maxHp - 50;
    case "controlGrid":
      return m.blueScore + m.redScore > 0 || m.zones.some((z) => z.owner !== -1 || z.blue > 0 || z.red > 0);
    case "markHunt":
      return m.units.some((u) => u.kills > 0 || u.marks !== 2);
    case "lastSquad":
      return m.units.some((u) => u.dead || u.hp < u.maxHp) || m.fogR < m.fogMax - 10;
  }
}

function main(): void {
  const stats = emptyStats();
  const ids = [...ALL_FIGHTER_IDS];
  let n = 0;
  const perMode = 24;
  for (const mode of MODES) {
    for (let i = 0; i < perMode; i++) {
      const seed = 1000 + n * 17 + i * 3;
      const diff = DIFFS[i % 3]!;
      const roster = Array.from({ length: 6 }, (_, k) => ids[(i + k + n) % ids.length]!);
      stats.matches++;
      stats.byMode[mode]!.n++;
      try {
        const m = runMatch(mode, seed, diff, roster);
        const dmg = m.units.reduce((s, u) => s + u.dmgDealt, 0);
        const kos = m.units.reduce((s, u) => s + u.kills, 0);
        if (m.ended) {
          stats.ended++;
          stats.byMode[mode]!.ends++;
        }
        stats.dmg += dmg;
        stats.kos += kos;
        stats.byMode[mode]!.dmg += dmg;
        if (objectiveProgress(m)) {
          stats.obj++;
          stats.byMode[mode]!.obj++;
        }
        if (m.units.some((u) => !Number.isFinite(u.hp))) stats.nans++;
        if (!m.ended) {
          console.error(`FAIL ${mode} seed=${seed} did not end`);
        }
        if (dmg <= 0 && mode !== "controlGrid") {
          console.warn(`WARN ${mode} seed=${seed} zero damage`);
        }
      } catch (err) {
        stats.crashes++;
        console.error(`CRASH ${mode} seed=${seed}`, err);
      }
      n++;
    }
  }

  {
    const m = new Match({
      mode: "coreRush",
      mapId: "circuitGarden",
      playerFighter: "shade",
      allyFighters: ["spark", "beacon"],
      enemyFighters: ["needle", "gale", "orbit"],
      difficulty: "easy",
      power: 1,
      seed: 9,
      aimAssist: true,
      duration: 20,
      headless: true,
    });
    const shade = m.units.find((u) => u.fighterId === "shade")!;
    const foe = m.units.find((u) => u.team !== shade.team)!;
    shade.x = 200;
    shade.y = 200;
    foe.x = 600;
    foe.y = 600;
    shade.hidden = true;
    shade.invis = 2;
    if (m.canSee(foe, shade)) throw new Error("invis should hide Shade");
    shade.invis = 0;
    shade.hidden = true;
    if (m.canSee(foe, shade)) throw new Error("far bush should hide Shade");
  }

  // Every fighter must be usable as player
  for (const f of FIGHTERS) {
    const roster = [f.id, "spark", "needle", "bulwark", "gale", "glitch"];
    const m = runMatch("coreRush", 42 + f.id.length, "normal", roster);
    if (!m.ended) throw new Error(`${f.id} match did not end`);
    if (m.units[0]!.fighterId !== f.id) throw new Error("player slot");
  }

  for (const map of MAPS) {
    const a = gatherSpawns(map, 0)[0]!;
    const b = gatherSpawns(map, 1)[0]!;
    const mid = midPoints(map, 1)[0]!;
    const seen = new Set<number>();
    const q = [[Math.floor(a.x / 40), Math.floor(a.y / 40)]];
    seen.add(q[0]![1] * map.w + q[0]![0]);
    while (q.length) {
      const [x, y] = q.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        const k = ny * map.w + nx;
        if (seen.has(k) || !walkable(map, nx, ny)) continue;
        seen.add(k);
        q.push([nx, ny]);
      }
    }
    const key = (x: number, y: number) => Math.floor(y / 40) * map.w + Math.floor(x / 40);
    if (!seen.has(key(b.x, b.y)) || !seen.has(key(mid.x, mid.y))) {
      throw new Error(`Map ${map.id} is not pathable spawn-to-spawn`);
    }
  }

  // Map coverage
  for (const map of MAPS) {
    const mode = map.modes[0]!;
    const m = runMatch(mode, 77 + map.w, "hard", ["spark", "shade", "orbit", "ripper", "prism", "tectonic"]);
    if (!m.ended) throw new Error(`map ${map.id} did not finish`);
  }

  console.log(JSON.stringify(stats, null, 2));
  const vaultObj = stats.byMode.vaultBreak!.obj;
  const fail =
    stats.crashes > 0 ||
    stats.nans > 0 ||
    stats.ended < stats.matches ||
    stats.dmg < 1000 ||
    stats.obj < stats.matches * 0.7 ||
    vaultObj < 12;
  if (fail) {
    throw new Error("SIM FAILED quality gates");
  }
  console.log("SIM OK", stats.matches, "matches", "dmg", Math.round(stats.dmg), "KOs", stats.kos);
}

main();
