import { TILE } from "./types";
import type { Barrier, MapDef, TileKind } from "./types";
import { tileAt, walkable } from "./maps";
import { dist, norm } from "../engine/math";

export function worldToTile(x: number, y: number): { tx: number; ty: number } {
  return { tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) };
}

export function tileCenter(tx: number, ty: number): { x: number; y: number } {
  return { x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE };
}

export function tileKindAt(map: MapDef, x: number, y: number): TileKind {
  const { tx, ty } = worldToTile(x, y);
  return tileAt(map, tx, ty);
}

export function inBush(map: MapDef, x: number, y: number): boolean {
  return tileKindAt(map, x, y) === "bush";
}

export function circleBlocked(
  map: MapDef,
  x: number,
  y: number,
  r: number,
  barriers: Barrier[],
  ignoreWater = false,
): boolean {
  const samples = 8;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    const k = tileKindAt(map, px, py);
    if (k === "wall" || (!ignoreWater && k === "water")) return true;
  }
  const k = tileKindAt(map, x, y);
  if (k === "wall" || (!ignoreWater && k === "water")) return true;
  for (const b of barriers) {
    if (b.life <= 0) continue;
    if (circleRect(x, y, r, b.x, b.y, b.w, b.h)) return true;
  }
  return false;
}

export function circleRect(
  cx: number,
  cy: number,
  cr: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const nx = Math.max(rx, Math.min(cx, rx + rw));
  const ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

export function moveCircle(
  map: MapDef,
  x: number,
  y: number,
  dx: number,
  dy: number,
  r: number,
  barriers: Barrier[],
): { x: number; y: number; hit: boolean } {
  let nx = x + dx;
  let ny = y + dy;
  let hit = false;
  if (circleBlocked(map, nx, y, r, barriers)) {
    nx = x;
    hit = true;
  }
  if (circleBlocked(map, nx, ny, r, barriers)) {
    ny = y;
    hit = true;
  }
  if (circleBlocked(map, nx, ny, r, barriers)) {
    return { x, y, hit: true };
  }
  return { x: nx, y: ny, hit };
}

export function losBlocked(
  map: MapDef,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  barriers: Barrier[],
): boolean {
  const d = dist(x0, y0, x1, y1);
  const steps = Math.max(2, Math.ceil(d / 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    if (tileKindAt(map, x, y) === "wall") return true;
    for (const b of barriers) {
      if (b.life <= 0) continue;
      if (b.kind === "mirror") continue;
      if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) return true;
    }
  }
  return false;
}

export function adjacentBush(map: MapDef, x: number, y: number, ox: number, oy: number): boolean {
  if (!inBush(map, x, y) && !inBush(map, ox, oy)) return false;
  const a = worldToTile(x, y);
  const b = worldToTile(ox, oy);
  return Math.abs(a.tx - b.tx) <= 1 && Math.abs(a.ty - b.ty) <= 1;
}

interface Node {
  x: number;
  y: number;
  g: number;
  h: number;
  px: number;
  py: number;
}

export function astar(
  map: MapDef,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  maxNodes = 500,
): { x: number; y: number }[] {
  const start = worldToTile(sx, sy);
  const goal = worldToTile(gx, gy);
  if (!walkable(map, goal.tx, goal.ty)) {
    const n = nearestWalkable(map, goal.tx, goal.ty);
    goal.tx = n.tx;
    goal.ty = n.ty;
  }
  if (!walkable(map, start.tx, start.ty)) {
    return [tileCenter(goal.tx, goal.ty)];
  }
  const key = (x: number, y: number) => y * map.w + x;
  const open: Node[] = [];
  const gScore = new Map<number, number>();
  const came = new Map<number, number>();
  const h = (x: number, y: number) => Math.abs(x - goal.tx) + Math.abs(y - goal.ty);
  const startK = key(start.tx, start.ty);
  gScore.set(startK, 0);
  open.push({ x: start.tx, y: start.ty, g: 0, h: h(start.tx, start.ty), px: -1, py: -1 });
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  let visited = 0;
  let found = false;
  while (open.length && visited < maxNodes) {
    open.sort((a, b) => a.g + a.h - (b.g + b.h));
    const cur = open.shift()!;
    visited++;
    if (cur.x === goal.tx && cur.y === goal.ty) {
      found = true;
      break;
    }
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!walkable(map, nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (!walkable(map, cur.x + dx, cur.y) || !walkable(map, cur.x, cur.y + dy))) {
        continue;
      }
      const cost = dx !== 0 && dy !== 0 ? 1.414 : 1;
      const nk = key(nx, ny);
      const ng = cur.g + cost;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        came.set(nk, key(cur.x, cur.y));
        open.push({ x: nx, y: ny, g: ng, h: h(nx, ny), px: cur.x, py: cur.y });
      }
    }
  }
  const path: { x: number; y: number }[] = [];
  if (found) {
    let ck = key(goal.tx, goal.ty);
    const sk = startK;
    while (ck !== sk) {
      const tx = ck % map.w;
      const ty = (ck - tx) / map.w;
      path.push(tileCenter(tx, ty));
      const prev = came.get(ck);
      if (prev === undefined) break;
      ck = prev;
    }
    path.reverse();
  } else {
    path.push(tileCenter(goal.tx, goal.ty));
  }
  return path;
}

export function nearestWalkable(map: MapDef, tx: number, ty: number): { tx: number; ty: number } {
  if (walkable(map, tx, ty)) return { tx, ty };
  for (let r = 1; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (walkable(map, tx + dx, ty + dy)) return { tx: tx + dx, ty: ty + dy };
      }
    }
  }
  return { tx, ty };
}

export function gatherSpawns(map: MapDef, team: 0 | 1): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const dir = team === 0 ? -1 : 1;
  const start = team === 0 ? map.h - 2 : 1;
  for (let k = 0; k < map.h && out.length < 18; k++) {
    const ty = start + k * dir;
    if (ty <= 0 || ty >= map.h - 1) continue;
    const row: { x: number; y: number }[] = [];
    for (let tx = 2; tx < map.w - 2; tx++) {
      if (walkable(map, tx, ty)) row.push(tileCenter(tx, ty));
    }
    if (row.length >= 5) out.push(...row);
  }
  if (!out.length) {
    const ty = team === 0 ? map.h - 3 : 3;
    const t = nearestWalkable(map, (map.w / 2) | 0, ty);
    out.push(tileCenter(t.tx, t.ty));
  }
  return out;
}

export function midPoints(map: MapDef, n: number): { x: number; y: number }[] {
  const cx = (map.w / 2) | 0;
  const cy = (map.h / 2) | 0;
  const pts: { x: number; y: number }[] = [];
  const ring = [
    [0, 0],
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
    [-2, -2],
    [2, 2],
    [-2, 2],
    [2, -2],
    [-4, 0],
    [4, 0],
  ];
  for (const [dx, dy] of ring) {
    if (pts.length >= n) break;
    const t = nearestWalkable(map, cx + dx, cy + dy);
    pts.push(tileCenter(t.tx, t.ty));
  }
  return pts;
}

export function steerTo(
  x: number,
  y: number,
  tx: number,
  ty: number,
): { mx: number; my: number } {
  const v = norm(tx - x, ty - y);
  return { mx: v.x, my: v.y };
}
