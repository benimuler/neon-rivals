import { ang, angTo, dist, norm, rotate } from "../engine/math";
import type { Rng } from "../engine/rng";
import { fighterById } from "./fighters";
import type { Barrier, MapDef, Particle, Proj, ProjKind, Team, Unit } from "./types";
import { UNIT_R } from "./types";
import { moveCircle } from "./world";

export interface Arena {
  map: MapDef;
  units: Unit[];
  projs: Proj[];
  barriers: Barrier[];
  particles: Particle[];
  rng: Rng;
  nextId(): number;
  headless: boolean;
  shake: number;
  hitstop: number;
  flash: number;
  vault: { x: number; y: number; hp: number; maxHp: number };
  modeVault: boolean;
}

function emit(
  a: Arena,
  x: number,
  y: number,
  color: string,
  n: number,
  speed: number,
  life: number,
  kind: Particle["kind"] = "spark",
): void {
  if (a.headless) return;
  for (let i = 0; i < n; i++) {
    const an = a.rng.float(0, Math.PI * 2);
    const s = a.rng.float(speed * 0.3, speed);
    a.particles.push({
      x,
      y,
      vx: Math.cos(an) * s,
      vy: Math.sin(an) * s,
      life,
      max: life,
      r: a.rng.float(2, 5),
      color,
      kind,
    });
  }
}

export function floatText(a: Arena, x: number, y: number, text: string, color: string): void {
  if (a.headless) return;
  a.particles.push({
    x,
    y,
    vx: 0,
    vy: -40,
    life: 0.7,
    max: 0.7,
    r: 0,
    color,
    kind: "text",
    text,
  });
}

function proj(
  a: Arena,
  owner: Unit,
  x: number,
  y: number,
  vx: number,
  vy: number,
  opts: Partial<Proj> & { kind: ProjKind; dmg: number },
): Proj {
  const p: Proj = {
    id: a.nextId(),
    owner: owner.id,
    team: owner.team,
    x,
    y,
    vx,
    vy,
    r: opts.r ?? 6,
    dmg: opts.dmg,
    life: opts.life ?? 0.7,
    maxLife: opts.life ?? 0.7,
    kind: opts.kind,
    pierce: opts.pierce ?? 0,
    bounce: opts.bounce ?? 0,
    delay: opts.delay ?? 0,
    explodeR: opts.explodeR ?? 0,
    flyWater: opts.flyWater ?? false,
    hitWall: opts.hitWall ?? true,
    heal: opts.heal ?? false,
    knock: opts.knock ?? 0,
    hit: new Set(),
    spin: opts.spin ?? 0,
  };
  a.projs.push(p);
  return p;
}

export function fireAttack(a: Arena, u: Unit, aimX: number, aimY: number): boolean {
  const f = fighterById(u.fighterId);
  if (u.dead || u.atkCd > 0 || u.ammo <= 0 || u.stun > 0) return false;
  const dir = norm(aimX, aimY);
  if (dir.x === 0 && dir.y === 0) {
    dir.x = Math.cos(u.facing);
    dir.y = Math.sin(u.facing);
  }
  u.facing = ang(dir.x, dir.y);
  const dmg = f.attackDmg * u.dmgMul;
  const ox = u.x + dir.x * (UNIT_R + 4);
  const oy = u.y + dir.y * (UNIT_R + 4);

  switch (f.attackKind) {
    case "scatter": {
      for (let i = -2; i <= 2; i++) {
        const r = rotate(dir.x, dir.y, i * 0.14);
        proj(a, u, ox, oy, r.x * 520, r.y * 520, {
          kind: "pellet",
          dmg: dmg * (1 - Math.abs(i) * 0.12),
          r: 5,
          life: 0.38,
        });
      }
      break;
    }
    case "rail": {
      const charged = u.charge >= 0.85;
      const pwr = 0.45 + u.charge * 0.55;
      proj(a, u, ox, oy, dir.x * (900 + u.charge * 400), dir.y * (900 + u.charge * 400), {
        kind: "rail",
        dmg: dmg * pwr,
        r: charged ? 7 : 4,
        life: 0.55,
        pierce: charged ? 3 : 0,
        flyWater: true,
      });
      u.charge = 0;
      break;
    }
    case "shock": {
      proj(a, u, ox, oy, dir.x * 380, dir.y * 380, {
        kind: "shock",
        dmg,
        r: 16,
        life: 0.32,
        knock: 220,
      });
      break;
    }
    case "dagger": {
      for (const off of [-0.08, 0.08]) {
        const r = rotate(dir.x, dir.y, off);
        proj(a, u, ox, oy, r.x * 620, r.y * 620, {
          kind: "dagger",
          dmg: dmg * 0.72,
          r: 4,
          life: 0.42,
        });
      }
      break;
    }
    case "beam": {
      const ally = nearestAllyHurt(a, u, f.range);
      if (ally && ally.hp < ally.maxHp * 0.92) {
        const ad = norm(ally.x - u.x, ally.y - u.y);
        proj(a, u, ox, oy, ad.x * 700, ad.y * 700, {
          kind: "heal",
          dmg: dmg * 1.15,
          r: 6,
          life: 0.4,
          heal: true,
          flyWater: true,
          hitWall: false,
        });
      } else {
        proj(a, u, ox, oy, dir.x * 700, dir.y * 700, {
          kind: "beam",
          dmg,
          r: 5,
          life: 0.42,
          flyWater: true,
        });
      }
      break;
    }
    case "lob": {
      proj(a, u, ox, oy, dir.x * 280, dir.y * 280, {
        kind: "bomb",
        dmg,
        r: 10,
        life: 1.15,
        delay: 0.7,
        explodeR: 58,
        flyWater: true,
        hitWall: false,
      });
      break;
    }
    case "gust": {
      proj(a, u, ox, oy, dir.x * 480, dir.y * 480, {
        kind: "gust",
        dmg,
        r: 12,
        life: 0.45,
        knock: 340,
        flyWater: true,
      });
      break;
    }
    case "drone": {
      const side = rotate(dir.x, dir.y, Math.PI / 2);
      const sign = u.droneT % 2 === 0 ? 1 : -1;
      const sx = u.x + side.x * 22 * sign;
      const sy = u.y + side.y * 22 * sign;
      proj(a, u, sx, sy, dir.x * 500, dir.y * 500, {
        kind: "drone",
        dmg,
        r: 7,
        life: 0.55,
        flyWater: true,
      });
      u.droneT++;
      break;
    }
    case "slash": {
      u.dashT = 0.14;
      u.dashVx = dir.x * 620;
      u.dashVy = dir.y * 620;
      proj(a, u, u.x, u.y, dir.x * 40, dir.y * 40, {
        kind: "slash",
        dmg,
        r: 22,
        life: 0.16,
        pierce: 8,
        hitWall: false,
        knock: 140,
      });
      break;
    }
    case "bounce": {
      proj(a, u, ox, oy, dir.x * 560, dir.y * 560, {
        kind: "light",
        dmg,
        r: 5,
        life: 0.85,
        bounce: 3,
        flyWater: true,
      });
      break;
    }
    case "boulder": {
      proj(a, u, ox, oy, dir.x * 260, dir.y * 260, {
        kind: "rock",
        dmg,
        r: 14,
        life: 0.9,
        knock: 200,
      });
      break;
    }
    case "shard": {
      for (let i = -1; i <= 1; i++) {
        const r = rotate(dir.x, dir.y, i * 0.12);
        proj(a, u, ox, oy, r.x * 580, r.y * 580, {
          kind: "shard",
          dmg: dmg * 0.7,
          r: 4,
          life: 0.4,
        });
      }
      break;
    }
  }

  u.ammo--;
  u.atkCd = f.attackCd;
  u.flash = 0.08;
  emit(a, ox, oy, f.accent, 6, 180, 0.25, "flash");
  return true;
}

export function fireSuper(a: Arena, u: Unit, aimX: number, aimY: number): boolean {
  const f = fighterById(u.fighterId);
  if (u.dead || u.super < f.superCost || u.stun > 0) return false;
  const dir = norm(aimX, aimY);
  if (dir.x === 0 && dir.y === 0) {
    dir.x = Math.cos(u.facing);
    dir.y = Math.sin(u.facing);
  }
  u.facing = ang(dir.x, dir.y);
  const dmg = f.attackDmg * u.dmgMul;
  u.super = 0;
  a.flash = Math.max(a.flash, 0.18);
  a.shake = Math.max(a.shake, 10);
  emit(a, u.x, u.y, f.color, 22, 260, 0.45, "ring");

  switch (f.superKind) {
    case "megaScatter": {
      for (let i = -4; i <= 4; i++) {
        const r = rotate(dir.x, dir.y, i * 0.13);
        proj(a, u, u.x, u.y, r.x * 600, r.y * 600, {
          kind: "pellet",
          dmg: dmg * 1.35,
          r: 7,
          life: 0.5,
        });
      }
      break;
    }
    case "pierceRail": {
      proj(a, u, u.x, u.y, dir.x * 1400, dir.y * 1400, {
        kind: "rail",
        dmg: dmg * 2.4,
        r: 8,
        life: 0.7,
        pierce: 12,
        flyWater: true,
        hitWall: false,
      });
      break;
    }
    case "barrier": {
      const p = { x: u.x + dir.x * 50, y: u.y + dir.y * 50 };
      const side = rotate(dir.x, dir.y, Math.PI / 2);
      a.barriers.push({
        x: p.x - side.x * 55 - 10,
        y: p.y - side.y * 55 - 10,
        w: 110,
        h: 28,
        team: u.team,
        life: 7,
        kind: "wall",
      });
      break;
    }
    case "invis": {
      u.invis = 4.2;
      break;
    }
    case "areaHeal": {
      for (const o of a.units) {
        if (o.dead || o.team !== u.team) continue;
        if (dist(u.x, u.y, o.x, o.y) < 150) {
          const heal = 900 * u.dmgMul;
          o.hp = Math.min(o.maxHp, o.hp + heal);
          u.healed += heal;
          floatText(a, o.x, o.y - 20, `+${heal | 0}`, "#5cff9a");
        }
      }
      emit(a, u.x, u.y, "#5cff9a", 28, 200, 0.6, "ring");
      break;
    }
    case "bigBomb": {
      proj(a, u, u.x + dir.x * 20, u.y + dir.y * 20, dir.x * 220, dir.y * 220, {
        kind: "bomb",
        dmg: dmg * 2.8,
        r: 16,
        life: 1.6,
        delay: 1.05,
        explodeR: 110,
        flyWater: true,
        hitWall: false,
      });
      break;
    }
    case "tornado": {
      proj(a, u, u.x, u.y, dir.x * 160, dir.y * 160, {
        kind: "tornado",
        dmg: dmg * 0.55,
        r: 28,
        life: 3.2,
        pierce: 99,
        knock: 280,
        flyWater: true,
        hitWall: false,
        spin: 8,
      });
      break;
    }
    case "barrage": {
      for (let i = 0; i < 10; i++) {
        const spread = rotate(dir.x, dir.y, (i - 4.5) * 0.1);
        const tx = u.x + spread.x * (80 + i * 28);
        const ty = u.y + spread.y * (80 + i * 28);
        proj(a, u, tx, ty - 80, 0, 220, {
          kind: "sat",
          dmg: dmg * 0.85,
          r: 10,
          life: 0.55 + i * 0.05,
          delay: 0.25 + i * 0.06,
          explodeR: 36,
          flyWater: true,
          hitWall: false,
        });
      }
      break;
    }
    case "multiDash": {
      u.dashT = 0.55;
      u.dashVx = dir.x * 720;
      u.dashVy = dir.y * 720;
      for (let i = 0; i < 4; i++) {
        proj(a, u, u.x, u.y, dir.x * (30 + i * 10), dir.y * (30 + i * 10), {
          kind: "slash",
          dmg: dmg * 1.1,
          r: 24,
          life: 0.5,
          pierce: 12,
          hitWall: false,
          knock: 160,
        });
      }
      break;
    }
    case "prismSplit": {
      for (let i = -2; i <= 2; i++) {
        const r = rotate(dir.x, dir.y, i * 0.18);
        proj(a, u, u.x, u.y, r.x * 600, r.y * 600, {
          kind: "light",
          dmg: dmg * 0.9,
          r: 5,
          life: 0.9,
          bounce: 4,
          flyWater: true,
        });
      }
      break;
    }
    case "quake": {
      for (let i = 1; i <= 5; i++) {
        const qx = u.x + dir.x * i * 55;
        const qy = u.y + dir.y * i * 55;
        proj(a, u, qx, qy, 0, 0, {
          kind: "quake",
          dmg: dmg * 1.15,
          r: 34,
          life: 0.35 + i * 0.08,
          delay: 0.08 * i,
          explodeR: 50,
          hitWall: false,
          knock: 240,
        });
      }
      break;
    }
    case "decoy": {
      u.decoyT = 5;
      u.decoyX = u.x - dir.x * 10;
      u.decoyY = u.y - dir.y * 10;
      u.invis = Math.max(u.invis, 1.1);
      break;
    }
  }
  return true;
}

export function fireGadget(a: Arena, u: Unit, aimX: number, aimY: number): boolean {
  const f = fighterById(u.fighterId);
  if (u.dead || u.gadgetCd > 0 || u.stun > 0) return false;
  const dir = norm(aimX, aimY);
  if (dir.x === 0 && dir.y === 0) {
    dir.x = Math.cos(u.facing);
    dir.y = Math.sin(u.facing);
  }
  u.gadgetCd = f.gadgetCd;
  const dmg = f.attackDmg * u.dmgMul * 0.6;

  switch (f.gadgetKind) {
    case "dash": {
      u.dashT = 0.16;
      u.dashVx = dir.x * 700;
      u.dashVy = dir.y * 700;
      u.invuln = Math.max(u.invuln, 0.16);
      break;
    }
    case "reveal": {
      for (const o of a.units) {
        if (o.team === u.team || o.dead) continue;
        if (dist(u.x, u.y, o.x, o.y) < 420) {
          o.hidden = false;
          o.invis = 0;
          o.flash = 0.4;
        }
      }
      break;
    }
    case "miniShield": {
      u.shield = 900;
      break;
    }
    case "smoke": {
      a.barriers.push({
        x: u.x - 36,
        y: u.y - 36,
        w: 72,
        h: 72,
        team: u.team,
        life: 5,
        kind: "shield",
      });
      u.invis = Math.max(u.invis, 1.4);
      break;
    }
    case "selfHeal": {
      const heal = 700;
      u.hp = Math.min(u.maxHp, u.hp + heal);
      u.healed += heal;
      floatText(a, u.x, u.y - 18, `+${heal}`, "#5cff9a");
      break;
    }
    case "mine": {
      proj(a, u, u.x, u.y, 0, 0, {
        kind: "mine",
        dmg: dmg * 2.2,
        r: 12,
        life: 12,
        delay: 0.4,
        explodeR: 52,
        hitWall: false,
      });
      break;
    }
    case "gustDash": {
      u.dashT = 0.18;
      u.dashVx = dir.x * 640;
      u.dashVy = dir.y * 640;
      proj(a, u, u.x, u.y, 0, 0, {
        kind: "gust",
        dmg,
        r: 30,
        life: 0.2,
        knock: 400,
        pierce: 8,
        hitWall: false,
      });
      break;
    }
    case "extraDrone": {
      for (const sign of [-1, 1]) {
        const side = rotate(dir.x, dir.y, (Math.PI / 2) * sign);
        proj(a, u, u.x + side.x * 26, u.y + side.y * 26, dir.x * 520, dir.y * 520, {
          kind: "drone",
          dmg: dmg * 1.4,
          r: 8,
          life: 0.6,
          flyWater: true,
        });
      }
      break;
    }
    case "speed": {
      u.speedMul = 1.55;
      u.speedT = 3.2;
      break;
    }
    case "mirror": {
      const p = { x: u.x + dir.x * 40, y: u.y + dir.y * 40 };
      a.barriers.push({
        x: p.x - 40,
        y: p.y - 8,
        w: 80,
        h: 16,
        team: u.team,
        life: 5,
        kind: "mirror",
      });
      break;
    }
    case "rockWall": {
      const p = { x: u.x + dir.x * 48, y: u.y + dir.y * 48 };
      a.barriers.push({
        x: p.x - 36,
        y: p.y - 16,
        w: 72,
        h: 32,
        team: u.team,
        life: 6,
        kind: "rock",
      });
      break;
    }
    case "blink": {
      const moved = moveCircle(a.map, u.x, u.y, dir.x * 130, dir.y * 130, UNIT_R, a.barriers);
      u.x = moved.x;
      u.y = moved.y;
      u.invuln = Math.max(u.invuln, 0.2);
      emit(a, u.x, u.y, f.color, 14, 200, 0.3, "flash");
      break;
    }
  }
  return true;
}

function nearestAllyHurt(a: Arena, u: Unit, range: number): Unit | null {
  let best: Unit | null = null;
  let bestD = range;
  for (const o of a.units) {
    if (o.id === u.id || o.dead || o.team !== u.team) continue;
    const d = dist(u.x, u.y, o.x, o.y);
    if (d < bestD && o.hp < o.maxHp) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function chargeNeedle(u: Unit, dt: number, holding: boolean): void {
  if (u.fighterId !== "needle" || u.dead) return;
  if (holding && u.ammo > 0 && u.atkCd <= 0) {
    u.charge = Math.min(1, u.charge + dt * 0.9);
  } else if (!holding) {
    u.charge = Math.max(0, u.charge - dt * 0.4);
  }
}

export function aimAt(u: Unit, tx: number, ty: number): { x: number; y: number } {
  return { x: tx - u.x, y: ty - u.y };
}

export function autoAimTarget(
  units: Unit[],
  u: Unit,
  range: number,
  canSee: (a: Unit, b: Unit) => boolean,
): Unit | null {
  let best: Unit | null = null;
  let bestD = range;
  for (const o of units) {
    if (o.dead || o.team === u.team) continue;
    if (!canSee(u, o)) continue;
    const d = dist(u.x, u.y, o.x, o.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function applyDamage(
  a: Arena,
  target: Unit,
  amount: number,
  src: Unit | null,
  knockAng = 0,
  knock = 0,
): number {
  if (target.dead || target.invuln > 0) return 0;
  let dmg = amount;
  if (target.shield > 0) {
    const soak = Math.min(target.shield, dmg);
    target.shield -= soak;
    dmg -= soak;
  }
  if (dmg <= 0) return 0;
  target.hp -= dmg;
  target.flash = 0.12;
  if (src) {
    target.lastHitBy = src.id;
    src.dmgDealt += dmg;
    src.super = Math.min(src.superMax, src.super + dmg * 0.85);
  }
  if (knock > 0) {
    target.kbX += Math.cos(knockAng) * knock;
    target.kbY += Math.sin(knockAng) * knock;
  }
  a.shake = Math.max(a.shake, Math.min(8, dmg / 400));
  if (dmg > 200) a.hitstop = Math.max(a.hitstop, 0.035);
  floatText(a, target.x, target.y - 16, `${dmg | 0}`, src && src.team === 0 ? "#ffd166" : "#ff6b8a");
  emit(a, target.x, target.y, "#ffe8a0", 5, 160, 0.28);
  return dmg;
}

export function explodeAt(
  a: Arena,
  x: number,
  y: number,
  r: number,
  dmg: number,
  owner: Unit | null,
  team: Team,
  knock = 180,
): void {
  emit(a, x, y, "#ff9a4a", 18, 240, 0.4, "flash");
  a.shake = Math.max(a.shake, 7);
  if (a.modeVault && team === 0 && dist(x, y, a.vault.x, a.vault.y) < r + 36) {
    a.vault.hp = Math.max(0, a.vault.hp - dmg * 0.7);
    if (owner) owner.vaultDmg += dmg * 0.7;
  }
  for (const u of a.units) {
    if (u.dead || u.team === team) continue;
    const d = dist(x, y, u.x, u.y);
    if (d < r + UNIT_R) {
      const falloff = 1 - (d / (r + UNIT_R)) * 0.45;
      applyDamage(a, u, dmg * falloff, owner, angTo(x, y, u.x, u.y), knock);
    }
  }
}

export { emit };
