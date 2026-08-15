import { rgba } from "../engine/math";
import { fighterById } from "../game/fighters";
import type { Match } from "../game/match";
import type { FighterDef } from "../game/types";
import { TILE, UNIT_R } from "../game/types";
import { tileAt } from "../game/maps";

const THEME: Record<string, { floor: string; wall: string; water: string; bush: string; grid: string }> = {
  alley: { floor: "#1a1430", wall: "#3a2a55", water: "#12304a", bush: "#163820", grid: "#00f0ff14" },
  garden: { floor: "#122418", wall: "#2a4a32", water: "#0c3040", bush: "#1c5a28", grid: "#5cff9a14" },
  harbor: { floor: "#121828", wall: "#2a3858", water: "#0a2848", bush: "#184030", grid: "#7ec8ff14" },
  plaza: { floor: "#221428", wall: "#4a2a50", water: "#201838", bush: "#283018", grid: "#ff7ad914" },
  canal: { floor: "#241810", wall: "#4a3820", water: "#102838", bush: "#2a3818", grid: "#d4a05a14" },
  yard: { floor: "#18141c", wall: "#383040", water: "#141828", bush: "#203018", grid: "#9b6bff14" },
};

export interface Cam {
  x: number;
  y: number;
  z: number;
}

export function cameraFor(m: Match, w: number, h: number): Cam {
  const p = m.player();
  let tx = p.x;
  let ty = p.y;
  if (m.koBanner > 0.55) {
    const victim = m.units.find((u) => u.dead && u.name === m.koName);
    if (victim) {
      tx = p.x * 0.35 + victim.x * 0.65;
      ty = p.y * 0.35 + victim.y * 0.65;
    }
  }
  const shakeX = (Math.random() - 0.5) * m.shake;
  const shakeY = (Math.random() - 0.5) * m.shake;
  const z = Math.min(w / 22, h / 16) / TILE;
  return { x: tx - w / (2 * z) + shakeX, y: ty - h / (2 * z) + shakeY, z };
}

export function drawWorld(ctx: CanvasRenderingContext2D, m: Match, cam: Cam, w: number, h: number): void {
  const th = THEME[m.map.theme] ?? THEME.alley!;
  ctx.fillStyle = "#07060f";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);

  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
  const x1 = Math.min(m.map.w, Math.ceil((cam.x + w / cam.z) / TILE) + 1);
  const y1 = Math.min(m.map.h, Math.ceil((cam.y + h / cam.z) / TILE) + 1);

  for (let ty = y0; ty < y1; ty++) {
    for (let tx = x0; tx < x1; tx++) {
      const k = tileAt(m.map, tx, ty);
      const x = tx * TILE;
      const y = ty * TILE;
      if (k === "wall") {
        ctx.fillStyle = th.wall;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "#ffffff10";
        ctx.fillRect(x, y, TILE, 4);
      } else if (k === "water") {
        ctx.fillStyle = th.water;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.strokeStyle = "#7ec8ff22";
        ctx.strokeRect(x + 6, y + 8, TILE - 12, TILE - 16);
      } else {
        ctx.fillStyle = th.floor;
        ctx.fillRect(x, y, TILE, TILE);
        if ((tx + ty) % 2 === 0) {
          ctx.fillStyle = th.grid;
          ctx.fillRect(x, y, TILE, TILE);
        }
      }
    }
  }

  for (const z of m.zones) {
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fillStyle = z.owner === 0 ? "#3d7cff44" : z.owner === 1 ? "#ff4d6d44" : "#ffd16633";
    ctx.fill();
    ctx.strokeStyle = z.owner === 0 ? "#7ec8ff" : z.owner === 1 ? "#ff7a90" : "#ffd166";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  if (m.cfg.mode === "vaultBreak") {
    ctx.save();
    ctx.translate(m.vault.x, m.vault.y);
    ctx.shadowColor = "#ffd166";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(24, -8);
    ctx.lineTo(18, 22);
    ctx.lineTo(-18, 22);
    ctx.lineTo(-24, -8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#1a1200";
    ctx.fillRect(-8, -4, 16, 14);
    ctx.restore();
    const ratio = m.vault.hp / m.vault.maxHp;
    ctx.fillStyle = "#0008";
    ctx.fillRect(m.vault.x - 28, m.vault.y - 30, 56, 6);
    ctx.fillStyle = ratio > 0.4 ? "#5cff9a" : "#ff4d6d";
    ctx.fillRect(m.vault.x - 28, m.vault.y - 30, 56 * ratio, 6);
  }

  for (const p of m.pickups) {
    if (p.carrier >= 0) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(m.time * 2);
    if (p.kind === "core") {
      ctx.fillStyle = "#00f0ff";
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = "#00f0ff";
      ctx.shadowBlur = 12;
      ctx.fill();
    } else {
      ctx.fillStyle = "#ffd166";
      star(ctx, 0, 0, 5, 9, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const b of m.barriers) {
    ctx.globalAlpha = Math.min(1, b.life / 2);
    ctx.fillStyle = b.kind === "mirror" ? "#ffe4f6" : b.kind === "rock" ? "#d4a05a" : "#4ad4a8";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.globalAlpha = 1;
  }

  for (let ty = y0; ty < y1; ty++) {
    for (let tx = x0; tx < x1; tx++) {
      if (tileAt(m.map, tx, ty) !== "bush") continue;
      ctx.fillStyle = THEME[m.map.theme]?.bush ?? "#163820";
      ctx.beginPath();
      ctx.ellipse(tx * TILE + 20, ty * TILE + 20, 17, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6dff7a55";
      ctx.beginPath();
      ctx.ellipse(tx * TILE + 16, ty * TILE + 16, 8, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const u of m.units) {
    if (u.dead) continue;
    if (u.decoyT > 0) {
      ctx.globalAlpha = 0.45;
      drawUnitBody(ctx, u.fighterId, u.decoyX, u.decoyY, u.facing, m.time, u.team, false, 0);
      ctx.globalAlpha = 1;
    }
  }

  const viewer = m.player();
  for (const u of m.units) {
    if (u.dead) continue;
    const vis = u.player || m.canSee(viewer, u) || u.team === viewer.team;
    if (!vis) continue;
    const ghost = u.invis > 0 || (u.hidden && u.team !== viewer.team);
    const blink = u.invuln > 0 && Math.floor(m.time * 16) % 2 === 0;
    ctx.globalAlpha = ghost ? 0.28 : blink ? 0.45 : 1;
    drawUnitBody(ctx, u.fighterId, u.x, u.y, u.facing, m.time, u.team, u.player, u.flash);
    ctx.globalAlpha = 1;
    drawUnitHud(ctx, u);
  }

  for (const p of m.projs) drawProj(ctx, p, m.time);

  for (const p of m.particles) {
    const a = p.life / p.max;
    ctx.globalAlpha = a;
    if (p.kind === "text" && p.text) {
      ctx.fillStyle = p.color;
      ctx.font = "bold 14px Heebo,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.text, p.x, p.y);
    } else if (p.kind === "ring") {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (1 - a) * 28 + p.r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (m.cfg.mode === "lastSquad") {
    ctx.save();
    ctx.fillStyle = "#5cff4a33";
    ctx.beginPath();
    ctx.rect(-2000, -2000, 8000, 8000);
    ctx.arc(m.ww / 2, m.wh / 2, m.fogR, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
    ctx.restore();
  }

  ctx.restore();

  if (m.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${m.flash * 0.35})`;
    ctx.fillRect(0, 0, w, h);
  }
}

export function drawUnitBody(
  ctx: CanvasRenderingContext2D,
  fighterId: string,
  x: number,
  y: number,
  facing: number,
  t: number,
  team: 0 | 1,
  player: boolean,
  flash: number,
): void {
  const f = fighterById(fighterId);
  const bob = Math.sin(t * 6 + x * 0.01) * 1.6;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = "#0006";
  ctx.beginPath();
  ctx.ellipse(0, 12, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(facing + Math.PI / 2);
  const col = flash > 0 ? "#fff" : f.color;
  ctx.fillStyle = col;
  ctx.strokeStyle = f.accent;
  ctx.lineWidth = 1.4;
  silhouette(ctx, f, team);
  ctx.fillStyle = team === 0 ? "#7ec8ff" : "#ff7a90";
  ctx.beginPath();
  ctx.arc(0, -16, 3.2, 0, Math.PI * 2);
  ctx.fill();
  if (player) {
    ctx.strokeStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, 0, UNIT_R + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function silhouette(ctx: CanvasRenderingContext2D, f: FighterDef, _team: 0 | 1): void {
  ctx.beginPath();
  switch (f.silhouette) {
    case "stocky":
      roundRect(ctx, -11, -10, 22, 20, 6);
      break;
    case "tall":
      roundRect(ctx, -8, -16, 16, 26, 5);
      break;
    case "slim":
      roundRect(ctx, -7, -13, 14, 22, 7);
      break;
    case "wide":
      roundRect(ctx, -14, -9, 28, 18, 5);
      break;
    case "round":
      ctx.arc(0, -2, 13, 0, Math.PI * 2);
      break;
    case "sharp":
      ctx.moveTo(0, -18);
      ctx.lineTo(11, 10);
      ctx.lineTo(-11, 10);
      ctx.closePath();
      break;
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = f.accent;
  ctx.beginPath();
  ctx.arc(0, -8, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawUnitHud(ctx: CanvasRenderingContext2D, u: import("../game/types").Unit): void {
  const w = 28;
  ctx.fillStyle = "#0009";
  ctx.fillRect(u.x - w / 2, u.y - 28, w, 4);
  ctx.fillStyle = u.hp / u.maxHp > 0.35 ? "#5cff9a" : "#ff4d6d";
  ctx.fillRect(u.x - w / 2, u.y - 28, w * (u.hp / u.maxHp), 4);
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(u.x, u.y, UNIT_R + 6, -Math.PI / 2, -Math.PI / 2 + (u.super / u.superMax) * Math.PI * 2);
  ctx.stroke();
  const pips = u.maxAmmo;
  for (let i = 0; i < pips; i++) {
    ctx.fillStyle = i < u.ammo ? "#fff" : "#ffffff33";
    ctx.fillRect(u.x - pips * 3 + i * 6, u.y + 16, 4, 4);
  }
  if (u.cores > 0) {
    ctx.fillStyle = "#00f0ff";
    ctx.font = "bold 11px Orbitron,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(u.cores), u.x, u.y - 32);
  }
}

function drawProj(ctx: CanvasRenderingContext2D, p: import("../game/types").Proj, t: number): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx) + p.spin * t);
  const col: Record<string, string> = {
    pellet: "#ffb020",
    rail: "#7ec8ff",
    shock: "#4ad4a8",
    dagger: "#9b6bff",
    beam: "#5cff9a",
    heal: "#b6ffd2",
    bomb: "#ff5a3c",
    gust: "#7af0ff",
    drone: "#4f8cff",
    slash: "#ff3d6e",
    light: "#ff7ad9",
    rock: "#d4a05a",
    shard: "#39ff88",
    tornado: "#b8ffff",
    sat: "#9ad0ff",
    quake: "#c48a3a",
    mine: "#ff8a6a",
  };
  ctx.fillStyle = col[p.kind] ?? "#fff";
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 10;
  if (p.kind === "rail" || p.kind === "light" || p.kind === "beam") {
    ctx.fillRect(-16, -2, 22, 4);
  } else if (p.kind === "tornado") {
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.r, p.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === "bomb" || p.kind === "sat" || p.kind === "mine") {
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawIdleFighter(
  ctx: CanvasRenderingContext2D,
  f: FighterDef,
  w: number,
  h: number,
  t: number,
): void {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#140e24");
  g.addColorStop(1, "#07060f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = rgba(f.color, 0.15);
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.78, 70, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(w / 2, h * 0.58);
  ctx.scale(3.2, 3.2);
  const rot = Math.sin(t * 1.4) * 0.18;
  drawUnitBody(ctx, f.id, 0, 0, rot, t, 0, false, 0);
  ctx.restore();
  ctx.fillStyle = f.color;
  ctx.font = "800 18px Orbitron,sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(f.name.en.toUpperCase(), w / 2, 28);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
}

export function drawMapPreview(ctx: CanvasRenderingContext2D, map: import("../game/types").MapDef, w: number, h: number): void {
  const th = THEME[map.theme] ?? THEME.alley!;
  ctx.fillStyle = "#07060f";
  ctx.fillRect(0, 0, w, h);
  const s = Math.min(w / map.w, h / map.h);
  const ox = (w - map.w * s) / 2;
  const oy = (h - map.h * s) / 2;
  for (let ty = 0; ty < map.h; ty++) {
    for (let tx = 0; tx < map.w; tx++) {
      const k = tileAt(map, tx, ty);
      ctx.fillStyle =
        k === "wall" ? th.wall : k === "water" ? th.water : k === "bush" ? th.bush : th.floor;
      ctx.fillRect(ox + tx * s, oy + ty * s, s + 0.5, s + 0.5);
    }
  }
}

function star(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spikes: number,
  outer: number,
  inner: number,
): void {
  let rot = Math.PI / 2 * 3;
  ctx.beginPath();
  ctx.moveTo(x, y - outer);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(x + Math.cos(rot) * outer, y + Math.sin(rot) * outer);
    rot += Math.PI / spikes;
    ctx.lineTo(x + Math.cos(rot) * inner, y + Math.sin(rot) * inner);
    rot += Math.PI / spikes;
  }
  ctx.closePath();
}
