import { ang, angTo, clamp, dist, lerp, norm } from "../engine/math";
import { Rng } from "../engine/rng";
import {
  applyDamage,
  autoAimTarget,
  chargeNeedle,
  explodeAt,
  fireAttack,
  fireGadget,
  fireSuper,
  floatText,
  type Arena,
} from "./combat";
import { fighterById, powerScale } from "./fighters";
import { mapByIdOrThrow, worldH, worldW } from "./maps";
import type {
  Barrier,
  InputCmd,
  KillEvent,
  MapDef,
  MatchConfig,
  MatchEvent,
  MatchResult,
  ModeId,
  Particle,
  Pickup,
  Proj,
  Team,
  Unit,
  Zone,
} from "./types";
import { TILE, UNIT_R } from "./types";
import {
  adjacentBush,
  circleBlocked,
  circleRect,
  gatherSpawns,
  inBush,
  midPoints,
  moveCircle,
  tileKindAt,
} from "./world";

const EMPTY_IN: InputCmd = {
  mx: 0,
  my: 0,
  aimX: 0,
  aimY: 0,
  fire: false,
  super: false,
  gadget: false,
  pin: 0,
};

export class Match implements Arena {
  cfg: MatchConfig;
  map: MapDef;
  units: Unit[] = [];
  projs: Proj[] = [];
  barriers: Barrier[] = [];
  particles: Particle[] = [];
  pickups: Pickup[] = [];
  zones: Zone[] = [];
  vault = { x: 0, y: 0, hp: 14000, maxHp: 14000 };
  modeVault = false;
  fogR = 9999;
  fogMax = 9999;
  time = 0;
  timeLeft = 120;
  countdown = 3;
  ended = false;
  result: MatchResult | null = null;
  killFeed: KillEvent[] = [];
  events: MatchEvent[] = [];
  rng: Rng;
  idSeq = 1;
  headless: boolean;
  shake = 0;
  hitstop = 0;
  flash = 0;
  blueScore = 0;
  redScore = 0;
  coreSpawnT = 0;
  pinT = 0;
  koBanner = 0;
  koName = "";
  ww = 0;
  wh = 0;
  aimAssist: boolean;

  constructor(cfg: MatchConfig) {
    this.cfg = cfg;
    this.map = mapByIdOrThrow(cfg.mapId);
    this.rng = new Rng(cfg.seed);
    this.headless = cfg.headless;
    this.aimAssist = cfg.aimAssist;
    this.timeLeft = cfg.duration;
    if (cfg.headless) this.countdown = 0;
    this.ww = worldW(this.map);
    this.wh = worldH(this.map);
    this.spawnRoster();
    this.setupMode();
  }

  nextId(): number {
    return this.idSeq++;
  }

  private spawnRoster(): void {
    const ids: { id: string; team: Team; player: boolean }[] = [
      { id: this.cfg.playerFighter, team: 0, player: true },
      { id: this.cfg.allyFighters[0], team: 0, player: false },
      { id: this.cfg.allyFighters[1], team: 0, player: false },
      { id: this.cfg.enemyFighters[0], team: 1, player: false },
      { id: this.cfg.enemyFighters[1], team: 1, player: false },
      { id: this.cfg.enemyFighters[2], team: 1, player: false },
    ];
    const aSp = gatherSpawns(this.map, 0);
    const bSp = gatherSpawns(this.map, 1);
    ids.forEach((slot, i) => {
      const spots = slot.team === 0 ? aSp : bSp;
      const slotI = i % 3;
      const p = spots[Math.floor(((slotI + 0.5) / 3) * spots.length)] ?? spots[0] ?? { x: this.ww / 2, y: this.wh / 2 };
      const jitter = this.rng.float(-18, 18);
      this.units.push(this.makeUnit(slot.id, slot.team, slot.player, p.x + jitter, p.y));
    });
  }

  private makeUnit(fighterId: string, team: Team, player: boolean, x: number, y: number): Unit {
    const f = fighterById(fighterId);
    const sc = powerScale(this.cfg.power);
    const maxHp = Math.round(f.hp * sc.hp);
    return {
      id: this.nextId(),
      fighterId,
      team,
      player,
      bot: !player,
      name: f.name.en,
      x,
      y,
      vx: 0,
      vy: 0,
      facing: team === 0 ? -Math.PI / 2 : Math.PI / 2,
      hp: maxHp,
      maxHp,
      ammo: f.ammo,
      maxAmmo: f.ammo,
      reloadT: 0,
      atkCd: 0,
      super: 0,
      superMax: f.superCost,
      gadgetCd: 0,
      gadgetMax: f.gadgetCd,
      invuln: 1.4,
      dead: false,
      respawn: 0,
      hidden: false,
      invis: 0,
      kbX: 0,
      kbY: 0,
      cores: 0,
      marks: this.cfg.mode === "markHunt" ? 2 : 0,
      power: this.cfg.power,
      dmgMul: sc.dmg,
      shield: 0,
      charge: 0,
      decoyT: 0,
      decoyX: x,
      decoyY: y,
      speedMul: 1,
      speedT: 0,
      stun: 0,
      lastHitBy: -1,
      kills: 0,
      deaths: 0,
      dmgDealt: 0,
      healed: 0,
      vaultDmg: 0,
      aliveTime: 0,
      strafe: this.rng.sign(),
      thinkT: 0,
      goalX: x,
      goalY: y,
      wx: x,
      wy: y,
      state: "obj",
      spawnX: x,
      spawnY: y,
      flash: 0,
      dashT: 0,
      dashVx: 0,
      dashVy: 0,
      droneT: 0,
    };
  }

  private setupMode(): void {
    const mids = midPoints(this.map, 8);
    if (this.cfg.mode === "coreRush") {
      for (const p of mids.slice(0, 5)) {
        this.pickups.push({ id: this.nextId(), kind: "core", x: p.x, y: p.y, carrier: -1, age: 0 });
      }
    }
    if (this.cfg.mode === "vaultBreak") {
      this.modeVault = true;
      const def = gatherSpawns(this.map, 1);
      const cx = this.ww / 2;
      let v = def[0] ?? midPoints(this.map, 1)[0]!;
      for (const s of def) {
        const betterY = s.y < v.y - 8;
        const closer = Math.abs(s.y - v.y) <= 8 && Math.abs(s.x - cx) < Math.abs(v.x - cx);
        if (betterY || closer) v = s;
      }
      this.vault.x = v.x;
      this.vault.y = v.y;
      this.vault.hp = 11000;
      this.vault.maxHp = 11000;
    }
    if (this.cfg.mode === "controlGrid") {
      if (this.map.id === "prismPlaza" || this.map.id === "voltHarbor") {
        const pts = midPoints(this.map, 5);
        this.zones.push(
          { x: pts[1]!.x, y: pts[3]!.y, r: 70, owner: -1, blue: 0, red: 0 },
          { x: pts[2]!.x, y: pts[4]!.y, r: 70, owner: -1, blue: 0, red: 0 },
        );
      } else {
        const c = mids[0]!;
        this.zones.push({ x: c.x, y: c.y, r: 78, owner: -1, blue: 0, red: 0 });
      }
    }
    if (this.cfg.mode === "lastSquad") {
      this.fogMax = Math.hypot(this.ww, this.wh) * 0.55;
      this.fogR = this.fogMax;
      this.timeLeft = Math.min(this.timeLeft, 100);
    }
  }

  player(): Unit {
    return this.units.find((u) => u.player) ?? this.units[0]!;
  }

  canSee(a: Unit, b: Unit): boolean {
    if (b.invis > 0 && dist(a.x, a.y, b.x, b.y) > UNIT_R * 2.2) return false;
    if (b.hidden) {
      if (adjacentBush(this.map, a.x, a.y, b.x, b.y)) return true;
      if (dist(a.x, a.y, b.x, b.y) < TILE * 1.15) return true;
      return false;
    }
    return true;
  }

  step(dt: number, inputs: Map<number, InputCmd>): void {
    if (this.ended) return;
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      if (!this.headless) dt *= 0.15;
    }
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flash = Math.max(0, this.flash - dt);
    this.koBanner = Math.max(0, this.koBanner - dt);
    this.pinT = Math.max(0, this.pinT - dt);

    if (this.countdown > 0) {
      this.countdown -= dt;
      this.tickFx(dt);
      return;
    }

    this.timeLeft -= dt;
    this.tickUnits(dt, inputs);
    this.tickProjs(dt);
    this.tickPickups(dt);
    this.tickMode(dt);
    this.tickBarriers(dt);
    this.tickFx(dt);
    this.checkEnd();
  }

  private tickUnits(dt: number, inputs: Map<number, InputCmd>): void {
    for (const u of this.units) {
      u.flash = Math.max(0, u.flash - dt);
      u.atkCd = Math.max(0, u.atkCd - dt);
      u.gadgetCd = Math.max(0, u.gadgetCd - dt);
      u.invuln = Math.max(0, u.invuln - dt);
      u.invis = Math.max(0, u.invis - dt);
      u.stun = Math.max(0, u.stun - dt);
      u.speedT = Math.max(0, u.speedT - dt);
      if (u.speedT <= 0) u.speedMul = 1;
      u.decoyT = Math.max(0, u.decoyT - dt);
      u.kbX *= Math.pow(0.08, dt);
      u.kbY *= Math.pow(0.08, dt);

      if (u.dead) {
        u.respawn -= dt;
        if (u.respawn <= 0 && this.cfg.mode !== "lastSquad") this.respawn(u);
        continue;
      }
      u.aliveTime += dt;
      if (u.ammo < u.maxAmmo) {
        u.reloadT += dt;
        const f = fighterById(u.fighterId);
        if (u.reloadT >= f.reload) {
          u.reloadT = 0;
          u.ammo++;
        }
      }

      const inn = inputs.get(u.id) ?? EMPTY_IN;
      if (inn.pin && this.pinT <= 0 && u.player) this.pinT = 1.6;

      const f = fighterById(u.fighterId);
      let aimX = inn.aimX;
      let aimY = inn.aimY;
      if (this.aimAssist || u.bot) {
        const tgt = autoAimTarget(this.units, u, f.range * 1.05, (a, b) => this.canSee(a, b));
        if (tgt) {
          const hasAim = Math.hypot(aimX, aimY) > 0.25;
          if (!hasAim || u.bot) {
            aimX = tgt.x - u.x;
            aimY = tgt.y - u.y;
          } else {
            const desired = angTo(u.x, u.y, tgt.x, tgt.y);
            const cur = ang(aimX, aimY);
            const blend = 0.55;
            const a2 = cur + (desired - cur) * blend;
            const mag = Math.hypot(aimX, aimY);
            aimX = Math.cos(a2) * mag;
            aimY = Math.sin(a2) * mag;
          }
        }
      }
      if (Math.hypot(aimX, aimY) > 0.05) u.facing = ang(aimX, aimY);

      chargeNeedle(u, dt, inn.fire && u.fighterId === "needle");
      if (u.fighterId === "needle") {
        if (!inn.fire && u.charge > 0.2 && u.ammo > 0 && u.atkCd <= 0) {
          fireAttack(this, u, aimX, aimY);
        }
      } else if (inn.fire) {
        fireAttack(this, u, aimX, aimY);
      }
      if (inn.super) fireSuper(this, u, aimX, aimY);
      if (inn.gadget) fireGadget(this, u, aimX, aimY);

      const def = fighterById(u.fighterId);
      const spd = def.speed * 62 * u.speedMul;
      let mx = clamp(inn.mx, -1, 1);
      let my = clamp(inn.my, -1, 1);
      const ml = Math.hypot(mx, my);
      if (ml > 1) {
        mx /= ml;
        my /= ml;
      }
      if (u.stun > 0) {
        mx = 0;
        my = 0;
      }

      if (u.dashT > 0) {
        u.dashT -= dt;
        mx = 0;
        my = 0;
        const moved = moveCircle(this.map, u.x, u.y, u.dashVx * dt, u.dashVy * dt, UNIT_R, this.barriers);
        u.x = moved.x;
        u.y = moved.y;
      } else {
        const ax = 14;
        u.vx = lerp(u.vx, mx * spd, 1 - Math.exp(-ax * dt));
        u.vy = lerp(u.vy, my * spd, 1 - Math.exp(-ax * dt));
        const moved = moveCircle(
          this.map,
          u.x,
          u.y,
          u.vx * dt + u.kbX * dt,
          u.vy * dt + u.kbY * dt,
          UNIT_R,
          this.barriers,
        );
        u.x = moved.x;
        u.y = moved.y;
        if (moved.hit) {
          u.vx *= 0.3;
          u.vy *= 0.3;
          u.kbX *= 0.2;
          u.kbY *= 0.2;
        }
      }

      u.x = clamp(u.x, UNIT_R, this.ww - UNIT_R);
      u.y = clamp(u.y, UNIT_R, this.wh - UNIT_R);
      u.hidden = inBush(this.map, u.x, u.y) && u.invis <= 0;
      if (u.fighterId === "shade" && u.hidden) u.speedMul = Math.max(u.speedMul, 1.12);

      if (this.cfg.mode === "lastSquad") {
        const cx = this.ww / 2;
        const cy = this.wh / 2;
        if (dist(u.x, u.y, cx, cy) > this.fogR) {
          applyDamage(this, u, 140 * dt, null);
        }
      }
      if (this.cfg.mode === "vaultBreak" && u.team === 0 && !u.dead && u.atkCd > 0) {
        if (dist(u.x, u.y, this.vault.x, this.vault.y) < 46) {
          const tick = 420 * u.dmgMul * dt;
          this.vault.hp = Math.max(0, this.vault.hp - tick);
          u.vaultDmg += tick;
        }
      }
    }
  }

  private tickProjs(dt: number): void {
    const keep: Proj[] = [];
    for (const p of this.projs) {
      p.life -= dt;
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.kind === "mine") {
          const foe = this.units.find(
            (u) => !u.dead && u.team !== p.team && dist(u.x, u.y, p.x, p.y) < 36,
          );
          if (foe && p.delay <= 0) {
            const owner = this.byId(p.owner);
            explodeAt(this, p.x, p.y, p.explodeR, p.dmg, owner, p.team, 220);
            continue;
          }
          if (p.life > 0) keep.push(p);
          continue;
        }
        if (p.delay > 0) {
          p.x += p.vx * dt * 0.35;
          p.y += p.vy * dt * 0.35;
          if (p.life > 0) keep.push(p);
          continue;
        }
        if (p.explodeR > 0) {
          explodeAt(this, p.x, p.y, p.explodeR, p.dmg, this.byId(p.owner), p.team, p.knock || 200);
          if (p.kind === "quake") {
            for (const u of this.units) {
              if (!u.dead && u.team !== p.team && dist(u.x, u.y, p.x, p.y) < p.explodeR) {
                u.stun = Math.max(u.stun, 0.55);
              }
            }
          }
          continue;
        }
      }

      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;
      const kind = tileKindAt(this.map, nx, ny);
      if (kind === "wall" && p.hitWall) {
        if (p.bounce > 0) {
          p.bounce--;
          const prevK = tileKindAt(this.map, p.x, ny);
          if (prevK === "wall") p.vy *= -1;
          else p.vx *= -1;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        } else if (p.explodeR > 0) {
          explodeAt(this, p.x, p.y, p.explodeR, p.dmg, this.byId(p.owner), p.team);
          continue;
        } else {
          continue;
        }
      } else if (kind === "water" && !p.flyWater && p.hitWall) {
        continue;
      } else {
        p.x = nx;
        p.y = ny;
      }

      for (const b of this.barriers) {
        if (b.life <= 0) continue;
        if (circleRect(p.x, p.y, p.r, b.x, b.y, b.w, b.h)) {
          if (b.kind === "mirror") {
            p.vx *= -1;
            p.vy *= -1;
            p.team = b.team;
          } else if (b.team !== p.team) {
            b.life -= 0.35;
            p.life = 0;
          }
        }
      }

      if (this.cfg.mode === "vaultBreak" && p.team === 0) {
        if (dist(p.x, p.y, this.vault.x, this.vault.y) < 58 + p.r) {
          const dmg = p.dmg * 0.85;
          this.vault.hp = Math.max(0, this.vault.hp - dmg);
          const owner = this.byId(p.owner);
          if (owner) owner.vaultDmg += dmg;
          p.life = 0;
        }
      }

      const owner = this.byId(p.owner);
      for (const u of this.units) {
        if (u.dead || u.team === p.team || p.hit.has(u.id)) continue;
        if (p.heal) continue;
        if (dist(p.x, p.y, u.x, u.y) < p.r + UNIT_R) {
          p.hit.add(u.id);
          if (p.explodeR > 0 && p.kind !== "tornado") {
            explodeAt(this, p.x, p.y, p.explodeR, p.dmg, owner, p.team, p.knock);
            p.life = 0;
            break;
          }
          applyDamage(this, u, p.dmg, owner, angTo(p.x, p.y, u.x, u.y), p.knock);
          if (p.kind === "tornado") {
            const pull = norm(p.x - u.x, p.y - u.y);
            u.kbX += pull.x * 40 + p.vx * 0.15;
            u.kbY += pull.y * 40 + p.vy * 0.15;
          }
          if (p.pierce > 0) p.pierce--;
          else {
            p.life = 0;
            break;
          }
        }
      }

      if (p.heal) {
        for (const u of this.units) {
          if (u.dead || u.team !== p.team || p.hit.has(u.id)) continue;
          if (dist(p.x, p.y, u.x, u.y) < p.r + UNIT_R) {
            p.hit.add(u.id);
            const heal = p.dmg;
            u.hp = Math.min(u.maxHp, u.hp + heal);
            if (owner) owner.healed += heal;
            floatText(this, u.x, u.y - 18, `+${heal | 0}`, "#5cff9a");
            p.life = 0;
            break;
          }
        }
      }

      if (p.life > 0 && p.x > -40 && p.y > -40 && p.x < this.ww + 40 && p.y < this.wh + 40) {
        keep.push(p);
      }
    }
    this.projs = keep;
  }

  private tickPickups(dt: number): void {
    for (const c of this.pickups) {
      c.age += dt;
      if (c.carrier >= 0) {
        const u = this.byId(c.carrier);
        if (!u || u.dead) {
          c.carrier = -1;
          continue;
        }
        c.x = u.x;
        c.y = u.y;
        continue;
      }
      for (const u of this.units) {
        if (u.dead) continue;
        if (dist(u.x, u.y, c.x, c.y) < UNIT_R + 12) {
          if (c.kind === "core") {
            c.carrier = u.id;
            u.cores++;
          } else {
            u.marks += 1;
            c.carrier = -2;
          }
          break;
        }
      }
    }
    this.pickups = this.pickups.filter((p) => p.carrier !== -2);
  }

  private tickMode(dt: number): void {
    if (this.cfg.mode === "coreRush") {
      this.coreSpawnT -= dt;
      const loose = this.pickups.filter((p) => p.kind === "core" && p.carrier < 0).length;
      const held = this.units.reduce((s, u) => s + u.cores, 0);
      if (this.coreSpawnT <= 0 && loose + held < 16) {
        const pts = midPoints(this.map, 8);
        const p = pts[this.rng.int(0, pts.length - 1)]!;
        const jx = this.rng.float(-40, 40);
        const jy = this.rng.float(-40, 40);
        if (!circleBlocked(this.map, p.x + jx, p.y + jy, 8, this.barriers)) {
          this.pickups.push({
            id: this.nextId(),
            kind: "core",
            x: p.x + jx,
            y: p.y + jy,
            carrier: -1,
            age: 0,
          });
        }
        this.coreSpawnT = 2.4;
      }
      this.blueScore = this.units.filter((u) => u.team === 0).reduce((s, u) => s + u.cores, 0);
      this.redScore = this.units.filter((u) => u.team === 1).reduce((s, u) => s + u.cores, 0);
    }

    if (this.cfg.mode === "markHunt") {
      this.blueScore = this.units.filter((u) => u.team === 0).reduce((s, u) => s + u.marks, 0);
      this.redScore = this.units.filter((u) => u.team === 1).reduce((s, u) => s + u.marks, 0);
    }

    if (this.cfg.mode === "vaultBreak") {
      this.blueScore = Math.round(this.vault.maxHp - this.vault.hp);
      this.redScore = Math.round(this.vault.hp);
    }

    if (this.cfg.mode === "controlGrid") {
      for (const z of this.zones) {
        let b = 0;
        let r = 0;
        for (const u of this.units) {
          if (u.dead) continue;
          if (dist(u.x, u.y, z.x, z.y) < z.r) {
            if (u.team === 0) b++;
            else r++;
          }
        }
        if (b > 0 && r === 0) z.blue = Math.min(1, z.blue + dt * 0.45);
        else if (r > 0 && b === 0) z.red = Math.min(1, z.red + dt * 0.45);
        else {
          z.blue = Math.max(0, z.blue - dt * 0.2);
          z.red = Math.max(0, z.red - dt * 0.2);
        }
        if (z.blue >= 1) {
          z.owner = 0;
          z.red = 0;
        }
        if (z.red >= 1) {
          z.owner = 1;
          z.blue = 0;
        }
        if (z.owner === 0 && r === 0) this.blueScore += dt * 8;
        if (z.owner === 1 && b === 0) this.redScore += dt * 8;
      }
    }

    if (this.cfg.mode === "lastSquad") {
      const t = clamp(1 - this.timeLeft / this.cfg.duration, 0, 1);
      this.fogR = lerp(this.fogMax, TILE * 5.5, Math.pow(t, 0.85));
      this.blueScore = this.units.filter((u) => u.team === 0 && !u.dead).length;
      this.redScore = this.units.filter((u) => u.team === 1 && !u.dead).length;
    }
  }

  private tickBarriers(dt: number): void {
    for (const b of this.barriers) b.life -= dt;
    this.barriers = this.barriers.filter((b) => b.life > 0);
  }

  private tickFx(dt: number): void {
    if (this.headless) {
      this.particles.length = 0;
      return;
    }
    const keep: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      if (p.life > 0) keep.push(p);
    }
    this.particles = keep.slice(-180);
  }

  killUnit(u: Unit): void {
    if (u.dead) return;
    u.dead = true;
    u.deaths++;
    u.hp = 0;
    u.respawn = this.cfg.mode === "lastSquad" ? 999 : 3.4;
    const killer = this.byId(u.lastHitBy);
    if (killer) {
      killer.kills++;
      if (this.cfg.mode === "markHunt") {
        const loot = 2 + Math.floor(u.marks * 0.5);
        killer.marks += loot;
        u.marks = Math.max(0, Math.floor(u.marks * 0.5));
        if (u.marks > 0) {
          this.pickups.push({
            id: this.nextId(),
            kind: "mark",
            x: u.x + this.rng.float(-20, 20),
            y: u.y + this.rng.float(-20, 20),
            carrier: -1,
            age: 0,
          });
        }
      }
      this.killFeed.unshift({
        t: this.time,
        killer: killer.name,
        victim: u.name,
        fighter: killer.fighterId,
      });
      this.killFeed = this.killFeed.slice(0, 5);
      this.koBanner = 1.4;
      this.koName = u.name;
    }
    if (u.cores > 0) {
      for (let i = 0; i < u.cores; i++) {
        this.pickups.push({
          id: this.nextId(),
          kind: "core",
          x: u.x + this.rng.float(-28, 28),
          y: u.y + this.rng.float(-28, 28),
          carrier: -1,
          age: 0,
        });
      }
      u.cores = 0;
      for (const p of this.pickups) if (p.carrier === u.id) p.carrier = -1;
    }
    this.shake = Math.max(this.shake, 12);
    this.flash = Math.max(this.flash, 0.12);
    if (!this.headless) {
      for (let i = 0; i < 28; i++) {
        const an = this.rng.float(0, Math.PI * 2);
        const s = this.rng.float(40, 280);
        this.particles.push({
          x: u.x,
          y: u.y,
          vx: Math.cos(an) * s,
          vy: Math.sin(an) * s,
          life: 0.55,
          max: 0.55,
          r: this.rng.float(3, 8),
          color: fighterById(u.fighterId).color,
          kind: "flash",
        });
      }
    }
  }

  private respawn(u: Unit): void {
    const spots = gatherSpawns(this.map, u.team);
    const p = spots[this.rng.int(0, spots.length - 1)]!;
    u.x = p.x;
    u.y = p.y;
    u.hp = u.maxHp;
    u.dead = false;
    u.invuln = 1.6;
    u.ammo = u.maxAmmo;
    u.vx = 0;
    u.vy = 0;
    u.hidden = false;
  }

  private checkEnd(): void {
    for (const u of this.units) {
      if (!u.dead && u.hp <= 0) this.killUnit(u);
    }
    if (this.ended) return;

    if (this.cfg.mode === "lastSquad") {
      const b = this.units.some((u) => u.team === 0 && !u.dead);
      const r = this.units.some((u) => u.team === 1 && !u.dead);
      if (!b || !r) {
        this.finish(!b && !r ? -1 : b ? 0 : 1, !b && !r ? "wipe" : "last");
        return;
      }
    }
    if (this.cfg.mode === "vaultBreak" && this.vault.hp <= 0) {
      this.finish(0, "vault");
      return;
    }
    if (this.timeLeft <= 0) {
      if (this.cfg.mode === "vaultBreak") {
        this.finish(1, "hold");
        return;
      }
      if (this.blueScore > this.redScore) this.finish(0, "score");
      else if (this.redScore > this.blueScore) this.finish(1, "score");
      else this.finish(-1, "draw");
    }
  }

  private finish(winner: Team | -1, reason: string): void {
    this.ended = true;
    this.timeLeft = Math.max(0, this.timeLeft);
    const p = this.player();
    const win = winner === 0;
    const trophies = win ? 8 + Math.min(8, p.kills * 2) : -Math.max(2, 6 - p.kills);
    this.result = {
      winner,
      reason,
      blueScore: Math.round(this.blueScore),
      redScore: Math.round(this.redScore),
      trophies,
      kills: p.kills,
      deaths: p.deaths,
      dmg: Math.round(p.dmgDealt),
      duration: this.time,
      playerFighter: p.fighterId,
      mode: this.cfg.mode,
    };
  }

  forfeit(): void {
    if (!this.ended) this.finish(1, "forfeit");
  }

  byId(id: number): Unit | null {
    return this.units.find((u) => u.id === id) ?? null;
  }

  living(team?: Team): Unit[] {
    return this.units.filter((u) => !u.dead && (team === undefined || u.team === team));
  }
}

export function defaultDuration(mode: ModeId): number {
  if (mode === "lastSquad") return 90;
  if (mode === "vaultBreak") return 120;
  if (mode === "controlGrid") return 100;
  return 110;
}
