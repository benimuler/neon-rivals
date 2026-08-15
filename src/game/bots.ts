import { angDiff, dist, norm } from "../engine/math";
import { fighterById } from "./fighters";
import type { Match } from "./match";
import type { BotDiff, InputCmd, Pickup, Unit } from "./types";
import { astar, midPoints, steerTo, tileKindAt } from "./world";
import { TILE } from "./types";

const DIFF = {
  easy: { react: 0.38, aim: 0.45, super: 0.35, gadget: 0.25, acc: 0.72, rangeMul: 0.85 },
  normal: { react: 0.2, aim: 0.72, super: 0.62, gadget: 0.5, acc: 0.88, rangeMul: 1 },
  hard: { react: 0.1, aim: 0.92, super: 0.85, gadget: 0.75, acc: 0.97, rangeMul: 1.08 },
} as const;

export function botInput(m: Match, u: Unit, diff: BotDiff): InputCmd {
  const d = DIFF[diff];
  const cmd: InputCmd = { mx: 0, my: 0, aimX: 0, aimY: 0, fire: false, super: false, gadget: false, pin: 0 };
  if (u.dead || m.countdown > 0) return cmd;

  u.thinkT -= 1 / 60;
  const foe = nearestVisibleFoe(m, u);
  const f = fighterById(u.fighterId);
  const hpRatio = u.hp / u.maxHp;

  if (u.thinkT <= 0) {
    u.thinkT = d.react + m.rng.float(0, 0.08);
    u.strafe = m.rng.sign();
    pickGoal(m, u, foe, hpRatio);
  }

  if (u.thinkT > d.react - 0.02 || dist(u.x, u.y, u.wx, u.wy) < 22) {
    const path = astar(m.map, u.x, u.y, u.goalX, u.goalY, diff === "hard" ? 420 : 280);
    const waypoint = path[Math.min(1, path.length - 1)] ?? { x: u.goalX, y: u.goalY };
    u.wx = waypoint.x;
    u.wy = waypoint.y;
  }
  let steer = avoidWalls(m, u.x, u.y, steerTo(u.x, u.y, u.wx, u.wy));

  if (foe && dist(u.x, u.y, foe.x, foe.y) < f.range * 0.95 * d.rangeMul) {
    u.state = "fight";
    const away = norm(u.x - foe.x, u.y - foe.y);
    const side = { x: -away.y * u.strafe, y: away.x * u.strafe };
    const ideal = f.range * 0.62;
    const fd = dist(u.x, u.y, foe.x, foe.y);
    const along = fd > ideal + 20 ? -0.35 : fd < ideal - 30 ? 0.7 : 0.05;
    steer = {
      mx: away.x * along + side.x * 0.85,
      my: away.y * along + side.y * 0.85,
    };
    if (hpRatio < 0.28 && m.cfg.mode !== "lastSquad") {
      u.state = "retreat";
      steer = { mx: away.x * 0.9 + side.x * 0.3, my: away.y * 0.9 + side.y * 0.3 };
    }
  }

  if (Math.hypot(steer.mx, steer.my) < 0.12) {
    const wob = m.time * (1.7 + u.id * 0.13);
    steer = { mx: Math.cos(wob) * 0.45, my: Math.sin(wob * 0.8) * 0.45 };
  }

  cmd.mx = steer.mx * d.acc + m.rng.float(-0.05, 0.05);
  cmd.my = steer.my * d.acc + m.rng.float(-0.05, 0.05);

  const vaultD = dist(u.x, u.y, m.vault.x, m.vault.y);
  const shootVault = m.cfg.mode === "vaultBreak" && u.team === 0 && vaultD < f.range * 1.05;
  if (shootVault && (!foe || dist(u.x, u.y, foe.x, foe.y) > 130)) {
    cmd.aimX = m.vault.x - u.x;
    cmd.aimY = m.vault.y - u.y;
    cmd.fire = u.ammo > 0;
    if (u.super >= u.superMax) cmd.super = true;
  } else if (foe) {
    const jitter = (1 - d.aim) * 40;
    cmd.aimX = foe.x - u.x + m.rng.float(-jitter, jitter);
    cmd.aimY = foe.y - u.y + m.rng.float(-jitter, jitter);
    const inRange = dist(u.x, u.y, foe.x, foe.y) < f.range * d.rangeMul;
    const facing = Math.abs(angDiff(u.facing, Math.atan2(cmd.aimY, cmd.aimX))) < 0.9;
    if (inRange && facing && u.ammo > 0) {
      if (u.fighterId === "needle") {
        cmd.fire = u.charge < 0.9 || dist(u.x, u.y, foe.x, foe.y) < 220;
      } else {
        cmd.fire = m.rng.chance(0.55 + d.aim * 0.4);
      }
    }
    const alliesNear = m.units.filter(
      (o) => o.team === u.team && !o.dead && dist(o.x, o.y, foe.x, foe.y) < 160,
    ).length;
    if (u.super >= u.superMax && inRange && m.rng.chance(d.super)) {
      if (alliesNear >= 1 || hpRatio < 0.5 || f.superKind === "areaHeal" || f.superKind === "barrier") {
        cmd.super = true;
      }
    }
    if (u.gadgetCd <= 0 && m.rng.chance(d.gadget * 0.08)) {
      if (hpRatio < 0.4 || inRange) cmd.gadget = true;
    }
  } else {
    cmd.aimX = Math.cos(u.facing);
    cmd.aimY = Math.sin(u.facing);
  }

  if (u.fighterId === "beacon") {
    const ally = m.units.find(
      (o) => o.team === u.team && o.id !== u.id && !o.dead && o.hp < o.maxHp * 0.7,
    );
    if (ally && dist(u.x, u.y, ally.x, ally.y) < f.range) {
      cmd.aimX = ally.x - u.x;
      cmd.aimY = ally.y - u.y;
      cmd.fire = true;
    }
  }

  return cmd;
}

function pickGoal(m: Match, u: Unit, foe: Unit | null, hpRatio: number): void {
  if (hpRatio < 0.22 && m.cfg.mode !== "lastSquad") {
    u.state = "retreat";
    u.goalX = u.spawnX;
    u.goalY = u.spawnY;
    return;
  }

  switch (m.cfg.mode) {
    case "coreRush": {
      if (u.cores >= 4 && hpRatio < 0.55) {
        u.goalX = u.spawnX;
        u.goalY = u.spawnY;
        u.state = "retreat";
        return;
      }
      const loose = nearestPickup(m, u, "core");
      const carrier = richestFoe(m, u);
      if (loose && (!carrier || dist(u.x, u.y, loose.x, loose.y) < dist(u.x, u.y, carrier.x, carrier.y) * 0.85)) {
        u.goalX = loose.x;
        u.goalY = loose.y;
        u.state = "obj";
      } else if (carrier) {
        u.goalX = carrier.x;
        u.goalY = carrier.y;
        u.state = "fight";
      } else if (foe) {
        u.goalX = foe.x;
        u.goalY = foe.y;
      } else {
        const mid = midPoints(m.map, 1)[0]!;
        u.goalX = mid.x;
        u.goalY = mid.y;
      }
      break;
    }
    case "vaultBreak": {
      if (u.team === 0) {
        u.goalX = m.vault.x;
        u.goalY = m.vault.y + 40;
        u.state = "obj";
        if (foe && dist(u.x, u.y, foe.x, foe.y) < 110 && hpRatio < 0.45) {
          u.goalX = foe.x;
          u.goalY = foe.y;
          u.state = "fight";
        }
      } else {
        if (foe) {
          u.goalX = foe.x;
          u.goalY = foe.y;
          u.state = "fight";
        } else {
          u.goalX = m.vault.x + (u.id % 3) * 30 - 30;
          u.goalY = m.vault.y + 70;
          u.state = "obj";
        }
      }
      break;
    }
    case "controlGrid": {
      const z = m.zones.slice().sort((a, b) => {
        const needA = a.owner === u.team ? 1 : 0;
        const needB = b.owner === u.team ? 1 : 0;
        return needA - needB || dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y);
      })[0];
      if (z) {
        u.goalX = z.x + (u.id % 3) * 16 - 16;
        u.goalY = z.y + ((u.id * 3) % 5) * 8 - 16;
        u.state = "obj";
      }
      if (foe && dist(u.x, u.y, foe.x, foe.y) < 200) {
        u.goalX = foe.x;
        u.goalY = foe.y;
        u.state = "fight";
      }
      break;
    }
    case "markHunt": {
      const mark = nearestPickup(m, u, "mark");
      const juicy = richestFoe(m, u);
      if (mark && (!juicy || dist(u.x, u.y, mark.x, mark.y) < 140)) {
        u.goalX = mark.x;
        u.goalY = mark.y;
        u.state = "obj";
      } else if (juicy) {
        u.goalX = juicy.x;
        u.goalY = juicy.y;
        u.state = "fight";
      } else if (foe) {
        u.goalX = foe.x;
        u.goalY = foe.y;
      }
      break;
    }
    case "lastSquad": {
      const cx = m.ww / 2;
      const cy = m.wh / 2;
      if (dist(u.x, u.y, cx, cy) > m.fogR - 80) {
        u.goalX = cx;
        u.goalY = cy;
        u.state = "retreat";
      } else if (foe) {
        u.goalX = foe.x;
        u.goalY = foe.y;
        u.state = "fight";
      } else {
        u.goalX = cx + m.rng.float(-60, 60);
        u.goalY = cy + m.rng.float(-60, 60);
      }
      break;
    }
  }
}

function avoidWalls(
  m: Match,
  x: number,
  y: number,
  steer: { mx: number; my: number },
): { mx: number; my: number } {
  const look = TILE * 0.7;
  const nx = x + steer.mx * look;
  const ny = y + steer.my * look;
  const k = tileKindAt(m.map, nx, ny);
  if (k !== "wall" && k !== "water") return steer;
  const opts = [0.7, -0.7, 1.2, -1.2, 1.7, -1.7];
  for (const a of opts) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const mx = steer.mx * c - steer.my * s;
    const my = steer.mx * s + steer.my * c;
    const kk = tileKindAt(m.map, x + mx * look, y + my * look);
    if (kk !== "wall" && kk !== "water") return { mx, my };
  }
  return steer;
}

function nearestVisibleFoe(m: Match, u: Unit): Unit | null {
  let best: Unit | null = null;
  let bestD = 9999;
  for (const o of m.units) {
    if (o.dead || o.team === u.team) continue;
    if (!m.canSee(u, o)) continue;
    const d = dist(u.x, u.y, o.x, o.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

function nearestPickup(m: Match, u: Unit, kind: Pickup["kind"]): Pickup | null {
  let best: Pickup | null = null;
  let bestD = 9999;
  for (const p of m.pickups) {
    if (p.kind !== kind || p.carrier >= 0) continue;
    const d = dist(u.x, u.y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function richestFoe(m: Match, u: Unit): Unit | null {
  let best: Unit | null = null;
  let score = -1;
  for (const o of m.units) {
    if (o.dead || o.team === u.team) continue;
    const s = o.cores * 3 + o.marks + (m.canSee(u, o) ? 1 : 0);
    if (s > score) {
      score = s;
      best = o;
    }
  }
  return score > 0 ? best : null;
}
