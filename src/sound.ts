import { Music } from "./music.ts";
import type { Place } from "./plan.ts";
import { Voices, lineFor } from "./voices.ts";

type Shape = OscillatorType;
const HORNS: Record<string, { type: Shape; notes: [pitch: number, delay: number, length: number][] }> = {
  standard: { type: "sawtooth", notes: [[392, 0, 0.45], [494, 0, 0.45]] },
  bell: { type: "triangle", notes: [[1568, 0, 0.5], [2349, 0, 0.35], [1568, 0.24, 0.8], [2349, 0.24, 0.5]] },
  chirp: { type: "square", notes: [[784, 0, 0.09], [784, 0.14, 0.16]] },
  bass: { type: "sawtooth", notes: [[98, 0, 1.1], [147, 0, 1.1], [196, 0.02, 1.1]] },
  melody: { type: "triangle", notes: [[784, 0, 0.16], [988, 0.13, 0.16], [1175, 0.26, 0.16], [988, 0.39, 0.16], [1319, 0.52, 0.5]] },
};

/** Every sound is made in code, apart from the shouts. Those are recordings, or the device's Cantonese voice, or two notes. */
export class Sound {
  muted = false;
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private engine?: { low: OscillatorNode; high: OscillatorNode; gain: GainNode; filter: BiquadFilterNode };
  private road?: GainNode;
  private skid?: GainNode;
  private beep?: GainNode;
  private rain?: GainNode;
  private rainLevel = 0.5;
  private hall?: GainNode;
  private lastWords = 0;
  private voices = new Voices();
  private music?: Music;
  private musicOn = true;

  /** Must be called from a click or key press, or browsers keep the sound blocked. */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const [low, high] = [0, 1].map(() => ctx.createOscillator());
    low.type = "sawtooth";
    high.type = "square";
    low.connect(filter);
    high.connect(filter);
    filter.connect(gain).connect(this.master);
    low.start();
    high.start();
    this.engine = { low, high, gain, filter };

    this.road = this.wash("lowpass", 420, 0.5);
    this.skid = this.wash("bandpass", 1700, 3);
    this.rain = this.wash("bandpass", 3400, 0.4);
    // The hollow roar of a tunnel
    this.hall = this.wash("bandpass", 190, 2.5);
    this.music = new Music(ctx, this.master);
    this.music.setPlaying(this.musicOn);

    // The speed display's alarm, cut into short beeps
    this.beep = ctx.createGain();
    this.beep.gain.value = 0;
    const chop = ctx.createGain();
    chop.gain.value = 0;
    const pulse = ctx.createOscillator();
    pulse.type = "square";
    pulse.frequency.value = 3.4;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    pulse.connect(depth).connect(chop.gain);
    const tone = ctx.createOscillator();
    tone.type = "square";
    tone.frequency.value = 1950;
    tone.connect(chop).connect(this.beep).connect(this.master);
    pulse.start();
    tone.start();
  }

  private wash(type: BiquadFilterType, pitch: number, q: number) {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise!;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = pitch;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.master!);
    source.start();
    return gain;
  }

  suspend() {
    void this.ctx?.suspend();
    window.speechSynthesis?.cancel();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) window.speechSynthesis?.cancel();
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    this.music?.setPlaying(on);
  }

  setRain(level: number) {
    this.rainLevel = level;
  }

  thunder() {
    this.hiss(0.7, 2.2, 0.5, 130);
    this.hiss(0.9, 1.4, 0.3, 90);
  }

  /** A burst of static before someone talks on the radio. */
  static() {
    this.hiss(0, 0.12, 0.07, 2400);
    this.tone(1150, 0.1, 0.05, 0.03, "square");
  }

  update(speed: number, throttle: number, slide: number, beeping: boolean, tunnel = false) {
    this.music?.update();
    if (!this.ctx || !this.engine) return;
    const now = this.ctx.currentTime;
    // The pitch falls back with each change of gear
    const [from, to] = [[0, 5], [5, 10.5], [10.5, 17], [17, 30]].find(([, top]) => speed < top) ?? [17, 30];
    const revs = 0.35 + 0.65 * Math.min(1, (speed - from) / (to - from));
    const pitch = 26 + (speed < 0.5 ? throttle * 24 : revs * 44);
    const { low, high, gain, filter } = this.engine;
    low.frequency.setTargetAtTime(pitch, now, 0.07);
    high.frequency.setTargetAtTime(pitch * 2.02, now, 0.07);
    filter.frequency.setTargetAtTime(170 + revs * 260 + throttle * 420, now, 0.08);
    gain.gain.setTargetAtTime(0.09 + throttle * 0.1, now, 0.08);
    this.rain?.gain.setTargetAtTime(tunnel ? 0 : this.rainLevel * 0.07, now, 0.25);
    this.hall?.gain.setTargetAtTime(tunnel ? Math.min(0.5, speed * 0.024) : 0, now, 0.25);
    this.road?.gain.setTargetAtTime(Math.min(0.3, speed * 0.013), now, 0.1);
    this.skid?.gain.setTargetAtTime(Math.abs(slide) > 2.4 ? Math.min(0.16, Math.abs(slide) * 0.018) : 0, now, 0.05);
    this.beep?.gain.setTargetAtTime(beeping ? 0.05 : 0, now, 0.02);
  }

  quiet() {
    if (this.ctx) for (const gain of [this.engine?.gain, this.road, this.skid, this.beep, this.hall]) gain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  loadVoices(place: Place) {
    if (this.ctx) void this.voices.load(this.ctx, place);
  }

  /** Someone calling out from the back. */
  shout(words: string, id: number, place?: string, dest?: number) {
    const now = performance.now();
    const recorded = this.voices.find(lineFor(place, dest), id);
    if (recorded && this.ctx && this.master) {
      if (now - this.lastWords < 700) return;
      this.lastWords = now;
      const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      source.buffer = recorded;
      gain.gain.value = 0.9;
      source.connect(gain).connect(this.master);
      source.start();
      return;
    }
    const voice = window.speechSynthesis?.getVoices().find((v) => /^(zh[-_]HK|yue)/i.test(v.lang));
    if (voice && !this.muted && now - this.lastWords > 1200) {
      this.lastWords = now;
      const speech = new SpeechSynthesisUtterance(words);
      speech.voice = voice;
      speech.lang = voice.lang;
      speech.rate = 1.25;
      speech.pitch = [0.7, 1.3, 1, 1.5, 0.85][id % 5];
      window.speechSynthesis.speak(speech);
      return;
    }
    const pitch = [262, 330, 294, 392, 220][id % 5];
    this.tone(pitch, 0, 0.16, 0.13, "sawtooth");
    this.tone(pitch * 1.3, 0.17, 0.3, 0.13, "sawtooth");
  }

  horn(id: string) {
    const { type, notes } = HORNS[id] ?? HORNS.standard;
    for (const [pitch, delay, length] of notes) this.tone(pitch, delay, length, 0.12, type);
  }

  honk(near: number) {
    for (const pitch of [440, 554]) this.tone(pitch, 0, 0.3, 0.09 * near, "square");
  }

  /** Trams have a bell instead: ding ding. */
  ding(near: number) {
    for (const [pitch, delay, length] of HORNS.bell.notes) this.tone(pitch, delay, length, 0.1 * near, "triangle");
  }

  coins(count: number) {
    this.tone(2093 + count * 60, 0, 0.1, 0.07, "sine");
    this.tone(2794 + count * 60, 0.06, 0.24, 0.06, "sine");
  }

  board() {
    this.tone(700, 0, 0.06, 0.06, "sine");
    this.hiss(0, 0.05, 0.08, 1400);
  }

  door() { this.hiss(0, 0.35, 0.12, 2600); }

  full() { [523, 659, 784, 1047].forEach((pitch, i) => this.tone(pitch, i * 0.09, i === 3 ? 0.6 : 0.16, 0.12, "triangle")); }

  crash(force: number) {
    const loud = Math.min(1, force / 14);
    this.hiss(0, 0.35, 0.3 + loud * 0.3, 380);
    this.hiss(0.04, 0.5, 0.12 + loud * 0.12, 3200);
    this.tone(82, 0, 0.3, 0.3 * loud + 0.1, "triangle");
  }

  scrape() { this.hiss(0, 0.1, 0.08, 900); }

  bad() {
    this.tone(196, 0, 0.16, 0.14, "triangle");
    this.tone(147, 0.14, 0.32, 0.14, "triangle");
  }

  siren() { for (let i = 0; i < 4; i++) this.tone(i % 2 ? 620 : 830, i * 0.17, 0.17, 0.09, "square"); }

  /** Climbs a scale as a combo grows. */
  combo(count: number) {
    const pitch = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][Math.min(count, 10) - 1] / 12);
    this.tone(pitch, 0, 0.09, 0.09, "triangle");
    this.tone(pitch * 1.5, 0.07, 0.2, 0.08, "triangle");
  }

  tick() { this.tone(1200, 0, 0.05, 0.07, "square"); }

  private tone(pitch: number, delay: number, length: number, volume: number, type: Shape) {
    if (!this.ctx || !this.master) return;
    const at = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = pitch;
    osc.connect(this.fade(at, length, volume)).connect(this.master);
    osc.start(at);
    osc.stop(at + length);
  }

  private hiss(delay: number, length: number, volume: number, pitch: number) {
    if (!this.ctx || !this.master || !this.noise) return;
    const at = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = pitch;
    source.connect(filter).connect(this.fade(at, length, volume)).connect(this.master);
    source.start(at, Math.random());
    source.stop(at + length);
  }

  private fade(at: number, length: number, volume: number) {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    return gain;
  }
}
