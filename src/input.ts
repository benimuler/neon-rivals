import type { InputCmd } from "./game/types";

export class Controls {
  keys = new Set<string>();
  mouse = { x: 0, y: 0, down: false };
  joy = { x: 0, y: 0, active: false, id: -1 };
  fire = false;
  super = false;
  gadget = false;
  pin = false;
  pause = false;
  aimX = 0;
  aimY = 0;
  canvas: HTMLCanvasElement | null = null;

  attach(canvas: HTMLCanvasElement, layer: HTMLElement): void {
    this.canvas = canvas;
    window.addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    canvas.addEventListener("mousemove", (e) => this.mouseToAim(e.clientX, e.clientY));
    canvas.addEventListener("mousedown", () => {
      this.mouse.down = true;
    });
    window.addEventListener("mouseup", () => {
      this.mouse.down = false;
    });

    layer.addEventListener("pointerdown", (e) => this.onPtr(e, "down"));
    layer.addEventListener("pointermove", (e) => this.onPtr(e, "move"));
    layer.addEventListener("pointerup", (e) => this.onPtr(e, "up"));
    layer.addEventListener("pointercancel", (e) => this.onPtr(e, "up"));
  }

  private mouseToAim(cx: number, cy: number): void {
    if (!this.canvas) return;
    const r = this.canvas.getBoundingClientRect();
    this.mouse.x = cx;
    this.mouse.y = cy;
    this.aimX = cx - (r.left + r.width / 2);
    this.aimY = cy - (r.top + r.height / 2);
  }

  private onPtr(e: PointerEvent, phase: "down" | "move" | "up"): void {
    const el = e.target as HTMLElement;
    const act = el.dataset.act;
    if (act === "stick" || this.joy.id === e.pointerId) {
      const base = el.closest("[data-act='stick']") as HTMLElement | null ?? el;
      const r = base.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.5);
      const y = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.5);
      if (phase === "down") {
        this.joy.active = true;
        this.joy.id = e.pointerId;
        base.setPointerCapture(e.pointerId);
      }
      if (phase === "up" && this.joy.id === e.pointerId) {
        this.joy = { x: 0, y: 0, active: false, id: -1 };
        return;
      }
      const l = Math.hypot(x, y) || 1;
      const s = Math.min(1, l);
      this.joy.x = (x / l) * s;
      this.joy.y = (y / l) * s;
      return;
    }
    if (!act) return;
    const on = phase !== "up";
    if (act === "fire") this.fire = on;
    if (act === "super") this.super = on;
    if (act === "gadget") this.gadget = on;
    if (act === "pin" && phase === "down") this.pin = true;
    if (act === "pause" && phase === "down") this.pause = true;
  }

  cmd(): InputCmd {
    let mx = 0;
    let my = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) mx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) mx += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) my -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) my += 1;
    if (this.joy.active) {
      mx = this.joy.x;
      my = this.joy.y;
    }
    const fire = this.fire || this.mouse.down || this.keys.has("Space");
    const sup = this.super || this.keys.has("KeyQ");
    const gad = this.gadget || this.keys.has("KeyE");
    const pin = this.pin || this.keys.has("KeyF");
    this.pin = false;
    return {
      mx,
      my,
      aimX: this.aimX,
      aimY: this.aimY,
      fire,
      super: sup,
      gadget: gad,
      pin: pin ? 1 : 0,
    };
  }

  consumePause(): boolean {
    const p = this.pause || this.keys.has("Escape");
    this.pause = false;
    this.keys.delete("Escape");
    return p;
  }
}
