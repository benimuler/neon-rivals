import { synth } from "../audio/synth";
import { botInput } from "../game/bots";
import { FIGHTERS, fighterById } from "../game/fighters";
import { MAPS, mapsForMode, recommendedMap } from "../game/maps";
import { defaultDuration, Match } from "../game/match";
import type { BotDiff, Lang, ModeId } from "../game/types";
import { t, type StrKey } from "../i18n";
import { Controls } from "../input";
import {
  applyMatchReward,
  AVATAR_COLORS,
  grantPin,
  isUnlocked,
  loadSave,
  nextLockedFighter,
  PINS,
  powerCost,
  TROPHY_CHESTS,
  unlockFighter,
  writeSave,
  type SaveData,
} from "../meta/save";
import { cameraFor, drawIdleFighter, drawMapPreview, drawWorld } from "../render/draw";
import { mapByIdOrThrow } from "../game/maps";

type Screen = "boot" | "home" | "fighters" | "mode" | "match" | "results" | "chests" | "settings" | "road";

const MODES: ModeId[] = ["coreRush", "lastSquad", "vaultBreak", "markHunt", "controlGrid"];

export class App {
  root: HTMLElement;
  save: SaveData;
  screen: Screen = "boot";
  canvas = document.createElement("canvas");
  ctx: CanvasRenderingContext2D;
  overlay = document.createElement("div");
  ui = document.createElement("div");
  controls = new Controls();
  match: Match | null = null;
  paused = false;
  pick = {
    fighter: "spark",
    mode: "coreRush" as ModeId,
    mapId: recommendedMap("coreRush").id,
    diff: "normal" as BotDiff,
  };
  lastResult: import("../game/types").MatchResult | null = null;
  chestReward = "";
  preview: HTMLCanvasElement | null = null;
  raf = 0;
  last = 0;
  acc = 0;
  endHold = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    this.canvas.id = "game";
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    this.ctx = ctx;
    this.overlay.className = "touch";
    this.ui.className = "screen";
    root.append(this.canvas, this.overlay, this.ui);
    this.applyLang();
    this.controls.attach(this.canvas, this.overlay);
    this.renderScreen();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    window.addEventListener("resize", () => this.fit());
    this.fit();
  }

  lang(): Lang {
    return this.save.lang;
  }

  tr(key: StrKey): string {
    return t(this.lang(), key);
  }

  applyLang(): void {
    document.documentElement.lang = this.save.lang;
    document.documentElement.dir = this.save.lang === "he" ? "rtl" : "ltr";
    this.persist();
  }

  persist(): void {
    writeSave(this.save);
    synth.setVolumes(this.save.sfx, this.save.music);
  }

  go(s: Screen): void {
    this.screen = s;
    synth.sfx("ui");
    if (s === "match") synth.playMusic("match");
    else synth.playMusic("menu");
    this.renderScreen();
  }

  renderScreen(): void {
    this.overlay.innerHTML = "";
    this.overlay.style.display = this.screen === "match" ? "block" : "none";
    this.ui.className = this.screen === "match" ? "screen hidden" : "screen";
    if (this.screen === "boot") this.ui.innerHTML = this.bootHtml();
    if (this.screen === "home") this.ui.innerHTML = this.homeHtml();
    if (this.screen === "fighters") this.ui.innerHTML = this.fightersHtml();
    if (this.screen === "mode") this.ui.innerHTML = this.modeHtml();
    if (this.screen === "results") this.ui.innerHTML = this.resultsHtml();
    if (this.screen === "chests") this.ui.innerHTML = this.chestsHtml();
    if (this.screen === "settings") this.ui.innerHTML = this.settingsHtml();
    if (this.screen === "road") this.ui.innerHTML = this.roadHtml();
    if (this.screen === "match") this.mountMatchHud();
    this.bind();
    this.mountPreview();
  }

  bootHtml(): string {
    return `<div class="boot-logo">
      <h1>NEON RIVALS</h1>
      <p>${this.tr("tagline")}</p>
      <p class="pulse" style="margin-top:28px">${this.tr("tap")}</p>
      <p class="credit">${this.tr("credit")}</p>
    </div>`;
  }

  homeHtml(): string {
    return `${this.top(this.tr("title"))}
      <div class="card span" style="display:flex;gap:12px;align-items:center">
        <div class="swatch sel" style="background:${this.save.color};width:44px;height:44px"></div>
        <div>
          <div class="brand">${this.save.name}</div>
          <div class="chip">🏆 ${this.save.trophies} · ${this.tr("coins")} ${this.save.scrap}</div>
        </div>
      </div>
      <div class="grid-home">
        <button class="card span btn primary" data-go="mode"><h3>${this.tr("play")}</h3><p>${this.tr("touchHint")}</p></button>
        <button class="card btn" data-go="fighters"><h3>${this.tr("fighters")}</h3><p>12</p></button>
        <button class="card btn" data-go="chests"><h3>${this.tr("chests")}</h3><p>${this.chestStatus()}</p></button>
        <button class="card btn" data-go="road"><h3>${this.tr("trophyRoad")}</h3></button>
        <button class="card btn" data-go="settings"><h3>${this.tr("settings")}</h3></button>
      </div>
      <p class="credit">${this.tr("credit")}</p>`;
  }

  fightersHtml(): string {
    const f = fighterById(this.pick.fighter);
    const unlocked = isUnlocked(this.save, f.id);
    const pow = this.save.power[f.id] ?? 1;
    const loc = this.lang();
    const tiles = FIGHTERS.map((x) => {
      const on = this.pick.fighter === x.id;
      const lock = !isUnlocked(this.save, x.id);
      return `<button class="fighter-tile ${on ? "sel" : ""} ${lock ? "lock" : ""}" data-fid="${x.id}" style="box-shadow:inset 0 0 24px ${x.color}33">
        <div class="nm" style="color:${x.color}">${x.name[loc]}</div>
        <div style="font-size:28px;line-height:1.2">◈</div>
        ${lock ? `<span class="lock-tag">${this.tr("locked")}</span>` : ""}
      </button>`;
    }).join("");
    return `${this.top(this.tr("selectFighter"), "home")}
      <div class="preview-wrap"><canvas id="preview"></canvas></div>
      <div class="kit">
        <div><b>${f.role[loc]}</b> · ${f.blurb[loc]}</div>
        <div>${this.tr("hp")} ${f.hp} · ${this.tr("speed")} ${f.speed.toFixed(2)} · ${this.tr("range")} ${f.range}</div>
        <div><b>${this.tr("attack")}</b> ${f.attackName[loc]}</div>
        <div><b>${this.tr("super")}</b> ${f.superName[loc]}</div>
        <div><b>${this.tr("gadget")}</b> ${f.gadgetName[loc]}</div>
        <div>${this.tr("power")} ${pow}/11 · 🏆 ${this.save.fighterTrophies[f.id] ?? 0}</div>
      </div>
      <div class="row">
        <button class="btn grow" data-act="powerup" ${!unlocked || pow >= 11 ? "disabled" : ""}>${this.tr("powerUp")} (${powerCost(pow)})</button>
        <button class="btn primary grow" data-go="mode" ${!unlocked ? "disabled" : ""}>${this.tr("next")}</button>
      </div>
      <div class="roster" style="margin-top:12px">${tiles}</div>`;
  }

  modeHtml(): string {
    const loc = this.lang();
    const modeCards = MODES.map((id) => {
      const on = this.pick.mode === id;
      return `<button class="btn mode-card ${on ? "primary" : ""}" data-mode="${id}">
        ${this.tr(id)}${on ? `<small>${this.tr((id + "Desc") as StrKey)}</small>` : ""}
      </button>`;
    }).join("");
    const maps = mapsForMode(this.pick.mode)
      .map(
        (m) =>
          `<button class="btn ${this.pick.mapId === m.id ? "primary" : ""}" data-map="${m.id}">${m.name[loc]}</button>`,
      )
      .join("");
    const diffs: BotDiff[] = ["easy", "normal", "hard"];
    const dbtns = diffs
      .map((d) => `<button class="btn ${this.pick.diff === d ? "primary" : ""}" data-diff="${d}">${this.tr(d)}</button>`)
      .join("");
    return `${this.top(this.tr("selectMode"), "fighters")}
      <div class="list">${modeCards}</div>
      <h3>${this.tr("map")}</h3>
      <div class="preview-wrap" style="height:140px"><canvas id="mapprev"></canvas></div>
      <div class="row">${maps}</div>
      <h3>${this.tr("difficulty")}</h3>
      <div class="row">${dbtns}</div>
      <button class="btn primary" data-act="start" style="margin-top:16px">${this.tr("start")}</button>
      <p class="credit">${this.tr("controls")}</p>`;
  }

  resultsHtml(): string {
    const r = this.lastResult;
    if (!r) return "";
    const win = r.winner === 0;
    const draw = r.winner < 0;
    const title = draw ? this.tr("draw") : win ? this.tr("victory") : this.tr("defeat");
    return `<div class="results">
      <h1 class="${win ? "win" : "lose"}">${title}</h1>
      <div class="chip">${this.tr(r.mode)} · ${r.blueScore} - ${r.redScore}</div>
      <p>🏆 ${r.trophies >= 0 ? "+" : ""}${r.trophies} · ${this.tr("kills")} ${r.kills} · ${this.tr("deaths")} ${r.deaths} · ${this.tr("damage")} ${r.dmg}</p>
      <div class="row" style="justify-content:center;margin-top:18px">
        <button class="btn" data-go="home">${this.tr("home")}</button>
        <button class="btn primary" data-act="start">${this.tr("rematch")}</button>
      </div>
    </div>`;
  }

  chestsHtml(): string {
    const remain = Math.max(0, this.save.freeChestAt - Date.now());
    const ready = remain <= 0;
    const next = TROPHY_CHESTS.find((n) => !this.save.claimedChests.includes(n) && this.save.trophies >= n);
    return `${this.top(this.tr("chests"), "home")}
      <div class="card">
        <h3>${this.tr("freeChest")}</h3>
        <div class="chest-box">${ready ? "▣" : "□"}</div>
        <p>${ready ? this.tr("chestReady") : `${this.tr("chestWait")} ${fmtMs(remain)}`}</p>
        <button class="btn primary" data-act="freechest" ${ready ? "" : "disabled"}>${this.tr("openChest")}</button>
      </div>
      <div class="card" style="margin-top:12px">
        <h3>${this.tr("trophyChest")}</h3>
        <p>${next ? `🏆 ${next}` : "—"}</p>
        <button class="btn mag" data-act="trophychest" ${next ? "" : "disabled"}>${this.tr("openChest")}</button>
      </div>
      ${this.chestReward ? `<div class="card" style="margin-top:12px"><h3>${this.chestReward}</h3></div>` : ""}`;
  }

  settingsHtml(): string {
    const sw = AVATAR_COLORS.map(
      (c) =>
        `<button class="swatch ${this.save.color === c ? "sel" : ""}" data-color="${c}" style="background:${c}"></button>`,
    ).join("");
    return `${this.top(this.tr("settings"), "home")}
      <label class="block">${this.tr("playerName")}<input class="field" id="nm" value="${this.save.name}" maxlength="12" /></label>
      <div class="row">${sw}</div>
      <label class="block">${this.tr("language")}
        <select class="field" id="lang">
          <option value="he" ${this.save.lang === "he" ? "selected" : ""}>עברית</option>
          <option value="en" ${this.save.lang === "en" ? "selected" : ""}>English</option>
        </select>
      </label>
      <label class="block">${this.tr("sfx")} <input type="range" id="sfx" min="0" max="1" step="0.05" value="${this.save.sfx}" /></label>
      <label class="block">${this.tr("music")} <input type="range" id="mus" min="0" max="1" step="0.05" value="${this.save.music}" /></label>
      <label class="block">${this.tr("joyOpacity")} <input type="range" id="joy" min="0.2" max="1" step="0.05" value="${this.save.joyOpacity}" /></label>
      <label class="block"><input type="checkbox" id="aim" ${this.save.aimAssist ? "checked" : ""} /> ${this.tr("aimAssist")}</label>
      <label class="block"><input type="checkbox" id="dbg" ${this.save.debugUnlock ? "checked" : ""} /> ${this.tr("debugUnlock")}</label>
      <p class="credit">${this.tr("controls")}</p>`;
  }

  roadHtml(): string {
    const items = TROPHY_CHESTS.map((n) => {
      const got = this.save.claimedChests.includes(n) || this.save.trophies >= n;
      return `<div class="card"><b>🏆 ${n}</b> · ${got ? this.tr("unlocked") : this.tr("needTrophies")}</div>`;
    }).join("");
    return `${this.top(this.tr("trophyRoad"), "home")}<div class="list">${items}</div>`;
  }

  top(title: string, back?: Screen): string {
    return `<div class="topbar">
      ${back ? `<button class="btn ghost" data-go="${back}">${this.tr("back")}</button>` : `<div class="brand">NR</div>`}
      <div class="brand">${title}</div>
      <div class="chip">🏆 ${this.save.trophies}</div>
    </div>`;
  }

  chestStatus(): string {
    return Date.now() >= this.save.freeChestAt ? this.tr("chestReady") : this.tr("chestWait");
  }

  mountMatchHud(): void {
    const op = this.save.joyOpacity;
    this.overlay.innerHTML = `
      <div class="hud" id="hud"></div>
      <div class="stick-base" data-act="stick" style="opacity:${op}"><div class="stick-knob" id="knob"></div></div>
      <button class="btn-atk" data-act="fire" style="opacity:${op}">${this.tr("attack")}</button>
      <button class="btn-sup" data-act="super">${this.tr("super")}</button>
      <button class="btn-gad" data-act="gadget">${this.tr("gadget")}</button>
      <button class="btn-pin" data-act="pin">${this.tr("pin")}</button>
      <button class="btn-pause" data-act="pause">❚❚</button>
      <div class="modal hidden" id="pause">
        <div class="card">
          <h3>${this.tr("pause")}</h3>
          <div class="row">
            <button class="btn primary" id="resume">${this.tr("resume")}</button>
            <button class="btn" id="forfeit">${this.tr("forfeit")}</button>
          </div>
        </div>
      </div>`;
    this.overlay.querySelector("#resume")?.addEventListener("click", () => {
      this.paused = false;
      this.overlay.querySelector("#pause")?.classList.add("hidden");
    });
    this.overlay.querySelector("#forfeit")?.addEventListener("click", () => {
      this.match?.forfeit();
      this.paused = false;
    });
  }

  bind(): void {
    this.ui.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => this.go((el as HTMLElement).dataset.go as Screen));
    });
    if (this.screen === "boot") {
      this.ui.addEventListener(
        "click",
        () => {
          synth.unlock();
          this.go("home");
        },
        { once: true },
      );
    }
    this.ui.querySelectorAll("[data-fid]").forEach((el) => {
      el.addEventListener("click", () => {
        this.pick.fighter = (el as HTMLElement).dataset.fid!;
        this.renderScreen();
      });
    });
    this.ui.querySelectorAll("[data-mode]").forEach((el) => {
      el.addEventListener("click", () => {
        this.pick.mode = (el as HTMLElement).dataset.mode as ModeId;
        this.pick.mapId = recommendedMap(this.pick.mode).id;
        this.renderScreen();
      });
    });
    this.ui.querySelectorAll("[data-map]").forEach((el) => {
      el.addEventListener("click", () => {
        this.pick.mapId = (el as HTMLElement).dataset.map!;
        this.renderScreen();
      });
    });
    this.ui.querySelectorAll("[data-diff]").forEach((el) => {
      el.addEventListener("click", () => {
        this.pick.diff = (el as HTMLElement).dataset.diff as BotDiff;
        this.renderScreen();
      });
    });
    this.ui.querySelector("[data-act='start']")?.addEventListener("click", () => this.startMatch());
    this.ui.querySelector("[data-act='powerup']")?.addEventListener("click", () => {
      const id = this.pick.fighter;
      const lv = this.save.power[id] ?? 1;
      const cost = powerCost(lv);
      if (lv < 11 && this.save.scrap >= cost) {
        this.save.scrap -= cost;
        this.save.power[id] = lv + 1;
        this.persist();
        this.renderScreen();
      }
    });
    this.ui.querySelector("[data-act='freechest']")?.addEventListener("click", () => this.openChest("free"));
    this.ui.querySelector("[data-act='trophychest']")?.addEventListener("click", () => this.openChest("trophy"));
    if (this.screen === "settings") {
      this.ui.querySelector("#nm")?.addEventListener("change", (e) => {
        this.save.name = (e.target as HTMLInputElement).value || "RIVAL";
        this.persist();
      });
      this.ui.querySelector("#lang")?.addEventListener("change", (e) => {
        this.save.lang = (e.target as HTMLSelectElement).value as Lang;
        this.applyLang();
        this.renderScreen();
      });
      this.ui.querySelector("#sfx")?.addEventListener("input", (e) => {
        this.save.sfx = Number((e.target as HTMLInputElement).value);
        this.persist();
      });
      this.ui.querySelector("#mus")?.addEventListener("input", (e) => {
        this.save.music = Number((e.target as HTMLInputElement).value);
        this.persist();
      });
      this.ui.querySelector("#joy")?.addEventListener("input", (e) => {
        this.save.joyOpacity = Number((e.target as HTMLInputElement).value);
        this.persist();
      });
      this.ui.querySelector("#aim")?.addEventListener("change", (e) => {
        this.save.aimAssist = (e.target as HTMLInputElement).checked;
        this.persist();
      });
      this.ui.querySelector("#dbg")?.addEventListener("change", (e) => {
        this.save.debugUnlock = (e.target as HTMLInputElement).checked;
        this.persist();
      });
    }
  }

  mountPreview(): void {
    const c = this.ui.querySelector("#preview") as HTMLCanvasElement | null;
    this.preview = c;
    if (c) {
      c.width = 640;
      c.height = 360;
    }
    const mp = this.ui.querySelector("#mapprev") as HTMLCanvasElement | null;
    if (mp) {
      mp.width = 640;
      mp.height = 280;
      const mctx = mp.getContext("2d");
      if (mctx) drawMapPreview(mctx, mapByIdOrThrow(this.pick.mapId), mp.width, mp.height);
    }
  }

  openChest(kind: "free" | "trophy"): void {
    synth.sfx("chest");
    if (kind === "free") this.save.freeChestAt = Date.now() + 90_000;
    if (kind === "trophy") {
      const n = TROPHY_CHESTS.find((x) => !this.save.claimedChests.includes(x) && this.save.trophies >= x);
      if (n !== undefined) this.save.claimedChests = [...this.save.claimedChests, n];
    }
    const locked = nextLockedFighter(this.save);
    if (locked && Math.random() < 0.7) {
      this.save = unlockFighter(this.save, locked);
      const f = fighterById(locked);
      this.chestReward = `${this.tr("newFighter")}: ${f.name[this.lang()]}`;
    } else {
      const pin = PINS.find((p) => !this.save.pins.includes(p.id)) ?? PINS[0]!;
      this.save = grantPin(this.save, pin.id);
      this.save.scrap += 25;
      this.chestReward = `${this.tr("newPin")}: ${pin[this.lang()]} +25 ${this.tr("coins")}`;
    }
    this.persist();
    this.renderScreen();
  }

  startMatch(): void {
    if (!isUnlocked(this.save, this.pick.fighter) && !this.save.debugUnlock) {
      this.pick.fighter = "spark";
    }
    const pool = FIGHTERS.map((f) => f.id).filter((id) => id !== this.pick.fighter);
    const pick3 = () => {
      const copy = [...pool];
      const out: string[] = [];
      for (let i = 0; i < 3; i++) out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]!);
      return out;
    };
    const allies = pick3();
    const enemies = pick3();
    const mapOk = MAPS.some((m) => m.id === this.pick.mapId) ? this.pick.mapId : recommendedMap(this.pick.mode).id;
    this.match = new Match({
      mode: this.pick.mode,
      mapId: mapOk,
      playerFighter: this.pick.fighter,
      allyFighters: [allies[0]!, allies[1]!],
      enemyFighters: [enemies[0]!, enemies[1]!, enemies[2]!],
      difficulty: this.pick.diff,
      power: this.save.power[this.pick.fighter] ?? 1,
      seed: (Math.random() * 1e9) | 0,
      aimAssist: this.save.aimAssist,
      duration: defaultDuration(this.pick.mode),
      headless: false,
    });
    this.paused = false;
    this.endHold = 0;
    this.go("match");
  }

  finishMatch(): void {
    const r = this.match?.result;
    if (!r) return;
    this.lastResult = r;
    const scrap = 12 + r.kills * 4 + (r.winner === 0 ? 20 : 6);
    this.save = applyMatchReward(this.save, r.playerFighter, r.trophies, scrap);
    this.persist();
    synth.sfx(r.winner === 0 ? "win" : "lose");
    this.match = null;
    this.go("results");
  }

  fit(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
  }

  loop(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    if (this.screen === "fighters" && this.preview) {
      const pctx = this.preview.getContext("2d");
      if (pctx) drawIdleFighter(pctx, fighterById(this.pick.fighter), this.preview.width, this.preview.height, now / 1000);
    }
    if (this.screen === "match" && this.match) {
      if (this.controls.consumePause()) {
        this.paused = !this.paused;
        this.overlay.querySelector("#pause")?.classList.toggle("hidden", !this.paused);
      }
      if (!this.paused) {
        this.acc += dt;
        const step = 1 / 60;
        while (this.acc >= step) {
          this.stepMatch(step);
          this.acc -= step;
        }
      }
      this.drawMatch();
      this.updateHud();
      if (this.match.ended) {
        this.endHold += dt;
        if (this.endHold > 1.6) this.finishMatch();
      }
    } else if (this.screen !== "match") {
      this.drawMenuBg(now / 1000);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  stepMatch(dt: number): void {
    const m = this.match!;
    const inputs = new Map<number, import("../game/types").InputCmd>();
    const p = m.player();
    const pc = this.controls.cmd();
    inputs.set(p.id, pc);
    if (pc.fire && p.atkCd <= 0.02 && p.ammo > 0) synth.sfx("shoot");
    if (pc.super && p.super >= p.superMax) synth.sfx("super");
    if (pc.pin) synth.sfx("ui");
    for (const u of m.units) {
      if (u.bot) inputs.set(u.id, botInput(m, u, m.cfg.difficulty));
    }
    const killsBefore = m.units.reduce((s, u) => s + u.kills, 0);
    const coresBefore = m.blueScore + m.redScore;
    m.step(dt, inputs);
    if (m.units.reduce((s, u) => s + u.kills, 0) > killsBefore) synth.sfx("ko");
    else if (m.shake > 4) synth.sfx("hit");
    if (m.cfg.mode === "coreRush" && m.blueScore + m.redScore > coresBefore) synth.sfx("pickup");
    const knob = this.overlay.querySelector("#knob") as HTMLElement | null;
    if (knob) {
      knob.style.transform = `translate(${this.controls.joy.x * 28}px, ${this.controls.joy.y * 28}px)`;
    }
  }

  drawMatch(): void {
    const m = this.match!;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cam = cameraFor(m, w, h);
    drawWorld(this.ctx, m, cam, w, h);
  }

  drawMenuBg(t: number): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    ctx.fillStyle = "#07060f";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      const x = ((i * 97 + t * 30) % (w + 80)) - 40;
      const y = (i * 73) % h;
      ctx.fillStyle = i % 2 ? "#00f0ff18" : "#ff2bd618";
      ctx.fillRect(x, y, 2, 40 + (i % 5) * 10);
    }
  }

  updateHud(): void {
    const m = this.match!;
    const hud = this.overlay.querySelector("#hud");
    if (!hud) return;
    const loc = this.lang();
    const mapName = m.map.name[loc];
    let scoreL = `${Math.round(m.blueScore)}`;
    let scoreR = `${Math.round(m.redScore)}`;
    let label = this.tr(m.cfg.mode);
    if (m.cfg.mode === "vaultBreak") {
      label = `${this.tr("vault")} ${Math.round((m.vault.hp / m.vault.maxHp) * 100)}%`;
    }
    const cd = m.countdown > 0 ? Math.ceil(m.countdown) : 0;
    const feed = m.killFeed
      .map((k) => `<div>${k.killer} ▸ ${k.victim}</div>`)
      .join("");
    const p = m.player();
    const hpPct = Math.max(0, p.hp / p.maxHp);
    const suPct = p.super / p.superMax;
    const pips = Array.from({ length: p.maxAmmo }, (_, i) => (i < p.ammo ? "●" : "○")).join(" ");
    hud.innerHTML = `
      <div class="hud-top">
        <div class="scorebox"><div class="t">${label}</div><div class="s blue">${scoreL}</div></div>
        <div class="scorebox"><div class="t">${mapName}</div><div class="s">${fmtTime(m.timeLeft)}</div></div>
        <div class="scorebox"><div class="t">${this.tr("vs")}</div><div class="s red">${scoreR}</div></div>
      </div>
      <div class="player-bars">
        <div class="pbar"><i style="width:${hpPct * 100}%;background:${hpPct > 0.35 ? "#5cff9a" : "#ff4d6d"}"></i></div>
        <div class="pbar gold"><i style="width:${suPct * 100}%"></i></div>
        <div class="pips">${pips} · ${fighterById(p.fighterId).name[loc]}</div>
      </div>
      <div class="feed">${feed}</div>
      ${m.koBanner > 0 ? `<div class="ko">${this.tr("ko")} ${m.koName}</div>` : ""}
      ${cd > 0 ? `<div class="count">${cd}</div>` : m.countdown > -0.55 && m.countdown <= 0 ? `<div class="count">${this.tr("go")}</div>` : ""}
      ${m.pinT > 0 ? `<div class="ko" style="top:62%">${PINS.find((p) => this.save.pins.includes(p.id))?.[loc] ?? "✦"}</div>` : ""}
      ${m.ended ? `<div class="ko">${m.result?.winner === 0 ? this.tr("victory") : m.result?.winner === 1 ? this.tr("defeat") : this.tr("draw")}</div>` : ""}
    `;
  }
}

function fmtMs(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function fmtTime(t: number): string {
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

