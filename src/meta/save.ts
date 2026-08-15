import { ALL_FIGHTER_IDS, STARTER_IDS, type Lang } from "../game/types";

export const PINS = [
  { id: "gg", en: "GG", he: "יפה", glyph: "✦" },
  { id: "fire", en: "LIT", he: "אש", glyph: "▲" },
  { id: "wow", en: "WOW", he: "וואו", glyph: "!" },
  { id: "oops", en: "OOPS", he: "אופס", glyph: "?" },
  { id: "thx", en: "THX", he: "תודה", glyph: "♥" },
  { id: "cry", en: "CRY", he: "בכי", glyph: "▼" },
] as const;

export const TROPHY_CHESTS = [20, 50, 90, 140, 200, 280, 380, 500];

export interface SaveData {
  name: string;
  color: string;
  lang: Lang;
  sfx: number;
  music: number;
  joyOpacity: number;
  aimAssist: boolean;
  trophies: number;
  fighterTrophies: Record<string, number>;
  unlocked: string[];
  power: Record<string, number>;
  pins: string[];
  scrap: number;
  freeChestAt: number;
  claimedChests: number[];
  debugUnlock: boolean;
  matches: number;
}

const KEY = "neon-rivals-v1";

function blank(): SaveData {
  const fighterTrophies: Record<string, number> = {};
  const power: Record<string, number> = {};
  for (const id of ALL_FIGHTER_IDS) {
    fighterTrophies[id] = 0;
    power[id] = 1;
  }
  return {
    name: "RIVAL",
    color: "#00f0ff",
    lang: "he",
    sfx: 0.85,
    music: 0.55,
    joyOpacity: 0.7,
    aimAssist: true,
    trophies: 0,
    fighterTrophies,
    unlocked: [...STARTER_IDS],
    power,
    pins: ["gg"],
    scrap: 40,
    freeChestAt: Date.now() + 90_000,
    claimedChests: [],
    debugUnlock: false,
    matches: 0,
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const parsed = { ...blank(), ...(JSON.parse(raw) as Partial<SaveData>) };
    parsed.unlocked = Array.from(new Set([...(parsed.unlocked ?? []), ...STARTER_IDS]));
    return parsed;
  } catch {
    return blank();
  }
}

export function writeSave(s: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore quota */
  }
}

export function isUnlocked(s: SaveData, id: string): boolean {
  return s.debugUnlock || s.unlocked.includes(id);
}

export function applyMatchReward(s: SaveData, fighterId: string, delta: number, scrap: number): SaveData {
  const next = { ...s, fighterTrophies: { ...s.fighterTrophies }, power: { ...s.power } };
  next.trophies = Math.max(0, next.trophies + delta);
  next.fighterTrophies[fighterId] = Math.max(0, (next.fighterTrophies[fighterId] ?? 0) + delta);
  next.scrap += scrap;
  next.matches += 1;
  return next;
}

export function nextLockedFighter(s: SaveData): string | null {
  return ALL_FIGHTER_IDS.find((id) => !isUnlocked(s, id)) ?? null;
}

export function unlockFighter(s: SaveData, id: string): SaveData {
  if (s.unlocked.includes(id)) return s;
  return { ...s, unlocked: [...s.unlocked, id] };
}

export function grantPin(s: SaveData, id: string): SaveData {
  if (s.pins.includes(id)) return s;
  return { ...s, pins: [...s.pins, id] };
}

export function powerCost(level: number): number {
  return 20 + (level - 1) * 18;
}

export const AVATAR_COLORS = [
  "#00f0ff",
  "#ff2bd6",
  "#ffd166",
  "#5cff9a",
  "#7ec8ff",
  "#ff5a3c",
  "#9b6bff",
  "#ffffff",
];
