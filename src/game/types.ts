export const TILE = 40;
export const UNIT_R = 14;
export const TICK = 1 / 60;

export type Team = 0 | 1;
export type ModeId = "coreRush" | "lastSquad" | "vaultBreak" | "markHunt" | "controlGrid";
export type BotDiff = "easy" | "normal" | "hard";
export type Lang = "he" | "en";

export type TileKind = "floor" | "wall" | "bush" | "water";

export type AttackKind =
  | "scatter"
  | "rail"
  | "shock"
  | "dagger"
  | "beam"
  | "lob"
  | "gust"
  | "drone"
  | "slash"
  | "bounce"
  | "boulder"
  | "shard";

export type SuperKind =
  | "megaScatter"
  | "pierceRail"
  | "barrier"
  | "invis"
  | "areaHeal"
  | "bigBomb"
  | "tornado"
  | "barrage"
  | "multiDash"
  | "prismSplit"
  | "quake"
  | "decoy";

export type GadgetKind =
  | "dash"
  | "reveal"
  | "miniShield"
  | "smoke"
  | "selfHeal"
  | "mine"
  | "gustDash"
  | "extraDrone"
  | "speed"
  | "mirror"
  | "rockWall"
  | "blink";

export interface Localized {
  en: string;
  he: string;
}

export interface FighterDef {
  id: string;
  name: Localized;
  role: Localized;
  blurb: Localized;
  color: string;
  accent: string;
  silhouette: "stocky" | "tall" | "slim" | "wide" | "round" | "sharp";
  hp: number;
  speed: number;
  ammo: number;
  reload: number;
  range: number;
  attackCd: number;
  attackDmg: number;
  attackKind: AttackKind;
  superKind: SuperKind;
  superCost: number;
  gadgetKind: GadgetKind;
  gadgetCd: number;
  gadgetName: Localized;
  superName: Localized;
  attackName: Localized;
  flyOverWater: boolean;
}

export interface MapDef {
  id: string;
  name: Localized;
  w: number;
  h: number;
  tiles: TileKind[];
  modes: ModeId[];
  theme: "alley" | "garden" | "harbor" | "plaza" | "canal" | "yard";
}

export interface InputCmd {
  mx: number;
  my: number;
  aimX: number;
  aimY: number;
  fire: boolean;
  super: boolean;
  gadget: boolean;
  pin: number;
}

export interface Unit {
  id: number;
  fighterId: string;
  team: Team;
  player: boolean;
  bot: boolean;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadT: number;
  atkCd: number;
  super: number;
  superMax: number;
  gadgetCd: number;
  gadgetMax: number;
  invuln: number;
  dead: boolean;
  respawn: number;
  hidden: boolean;
  invis: number;
  kbX: number;
  kbY: number;
  cores: number;
  marks: number;
  power: number;
  dmgMul: number;
  shield: number;
  charge: number;
  decoyT: number;
  decoyX: number;
  decoyY: number;
  speedMul: number;
  speedT: number;
  stun: number;
  lastHitBy: number;
  kills: number;
  deaths: number;
  dmgDealt: number;
  healed: number;
  vaultDmg: number;
  aliveTime: number;
  strafe: number;
  thinkT: number;
  goalX: number;
  goalY: number;
  wx: number;
  wy: number;
  state: "idle" | "obj" | "fight" | "retreat" | "hide" | "regroup";
  spawnX: number;
  spawnY: number;
  flash: number;
  dashT: number;
  dashVx: number;
  dashVy: number;
  droneT: number;
}

export type ProjKind =
  | "pellet"
  | "rail"
  | "shock"
  | "dagger"
  | "beam"
  | "bomb"
  | "gust"
  | "drone"
  | "slash"
  | "light"
  | "rock"
  | "shard"
  | "tornado"
  | "sat"
  | "quake"
  | "heal"
  | "mine";

export interface Proj {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  life: number;
  maxLife: number;
  kind: ProjKind;
  pierce: number;
  bounce: number;
  delay: number;
  explodeR: number;
  flyWater: boolean;
  hitWall: boolean;
  heal: boolean;
  knock: number;
  hit: Set<number>;
  spin: number;
}

export interface Barrier {
  x: number;
  y: number;
  w: number;
  h: number;
  team: Team;
  life: number;
  kind: "wall" | "shield" | "mirror" | "rock";
}

export interface Pickup {
  id: number;
  kind: "core" | "mark";
  x: number;
  y: number;
  carrier: number;
  age: number;
}

export interface Zone {
  x: number;
  y: number;
  r: number;
  owner: Team | -1;
  blue: number;
  red: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  color: string;
  kind: "spark" | "ring" | "text" | "smoke" | "flash";
  text?: string;
}

export interface KillEvent {
  t: number;
  killer: string;
  victim: string;
  fighter: string;
}

export interface MatchEvent {
  t: number;
  kind: "ko" | "core" | "vault" | "zone" | "super" | "unlock";
  msg: string;
}

export interface MatchConfig {
  mode: ModeId;
  mapId: string;
  playerFighter: string;
  allyFighters: [string, string];
  enemyFighters: [string, string, string];
  difficulty: BotDiff;
  power: number;
  seed: number;
  aimAssist: boolean;
  duration: number;
  headless: boolean;
}

export interface MatchResult {
  winner: Team | -1;
  reason: string;
  blueScore: number;
  redScore: number;
  trophies: number;
  kills: number;
  deaths: number;
  dmg: number;
  duration: number;
  playerFighter: string;
  mode: ModeId;
}

export const STARTER_IDS = ["spark", "needle", "bulwark"] as const;
export const ALL_FIGHTER_IDS = [
  "spark",
  "needle",
  "bulwark",
  "shade",
  "beacon",
  "demolition",
  "gale",
  "orbit",
  "ripper",
  "prism",
  "tectonic",
  "glitch",
] as const;
