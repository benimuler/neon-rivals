export class Synth {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  musicGain: GainNode | null = null;
  sfxGain: GainNode | null = null;
  musicOn = false;
  mode: "menu" | "match" | "off" = "off";
  step = 0;
  timer: number | null = null;
  sfxVol = 0.85;
  musicVol = 0.55;

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicVol;
    this.sfxGain.gain.value = this.sfxVol;
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVol = sfx;
    this.musicVol = music;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
    if (this.musicGain) this.musicGain.gain.value = music;
  }

  playMusic(mode: "menu" | "match"): void {
    this.unlock();
    this.mode = mode;
    if (this.musicOn) return;
    this.musicOn = true;
    this.tickMusic();
  }

  stopMusic(): void {
    this.musicOn = false;
    this.mode = "off";
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private tickMusic(): void {
    if (!this.musicOn || !this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const menu = this.mode === "menu";
    const bpm = menu ? 92 : 128;
    const beat = 60 / bpm;
    const scale = menu ? [0, 3, 7, 10, 12, 15] : [0, 2, 3, 7, 8, 10, 12];
    const root = menu ? 110 : 98;
    const note = scale[this.step % scale.length]!;
    const freq = root * Math.pow(2, note / 12);
    this.tone(freq, t, beat * 0.7, menu ? "triangle" : "square", 0.045, this.musicGain);
    if (!menu && this.step % 2 === 0) {
      this.noise(t, 0.04, 0.03, 800);
    }
    if (this.step % 4 === 0) {
      this.tone(root / 2, t, beat * 1.1, "sawtooth", 0.03, this.musicGain);
    }
    this.step++;
    this.timer = window.setTimeout(() => this.tickMusic(), beat * 1000);
  }

  private tone(
    freq: number,
    when: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    dest: GainNode,
  ): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g);
    g.connect(dest);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  private noise(when: number, dur: number, vol: number, freq: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(when);
    src.stop(when + dur);
  }

  sfx(kind: "ui" | "shoot" | "hit" | "ko" | "super" | "pickup" | "win" | "lose" | "chest"): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const dest = this.sfxGain;
    const t = this.ctx.currentTime;
    switch (kind) {
      case "ui":
        this.tone(520, t, 0.07, "square", 0.06, dest);
        break;
      case "shoot":
        this.tone(240, t, 0.08, "square", 0.07, dest);
        this.noise(t, 0.05, 0.04, 1200);
        break;
      case "hit":
        this.tone(140, t, 0.09, "sawtooth", 0.08, dest);
        break;
      case "ko":
        this.tone(90, t, 0.25, "sawtooth", 0.1, dest);
        this.tone(180, t + 0.05, 0.2, "square", 0.06, dest);
        break;
      case "super":
        this.tone(220, t, 0.18, "sawtooth", 0.09, dest);
        this.tone(330, t + 0.08, 0.2, "square", 0.07, dest);
        this.tone(440, t + 0.16, 0.22, "triangle", 0.06, dest);
        break;
      case "pickup":
        this.tone(660, t, 0.1, "triangle", 0.07, dest);
        this.tone(880, t + 0.06, 0.1, "triangle", 0.05, dest);
        break;
      case "win":
        [0, 4, 7, 12].forEach((n, i) => this.tone(330 * Math.pow(2, n / 12), t + i * 0.12, 0.2, "triangle", 0.08, dest));
        break;
      case "lose":
        this.tone(196, t, 0.3, "sawtooth", 0.07, dest);
        this.tone(147, t + 0.2, 0.4, "triangle", 0.06, dest);
        break;
      case "chest":
        this.tone(392, t, 0.12, "square", 0.07, dest);
        this.tone(523, t + 0.1, 0.16, "triangle", 0.08, dest);
        break;
    }
  }
}

export const synth = new Synth();
