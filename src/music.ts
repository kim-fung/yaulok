const note = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Four bars, each a bass note and the chord above it. */
const CHORDS = [[41, 60, 64, 69], [43, 59, 62, 67], [40, 59, 62, 67], [45, 60, 64, 67], [38, 60, 65, 69], [43, 59, 65, 69], [36, 59, 64, 67], [36, 60, 64, 70]];
const TUNE = [72, 74, 76, 79, 81, 84];
const BEAT = 60 / 84;

/** Slow late-night radio pop, made up as it goes along. */
export class Music {
  private ctx: AudioContext;
  private out: GainNode;
  private next = 0;
  private step = 0;
  private playing = false;
  private at = 2;

  constructor(ctx: AudioContext, master: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // Sounds as if it comes from a small dashboard speaker
    const warm = ctx.createBiquadFilter();
    warm.type = "lowpass";
    warm.frequency.value = 2100;
    this.out.connect(warm).connect(master);
  }

  setPlaying(playing: boolean) {
    this.playing = playing;
    this.out.gain.setTargetAtTime(playing ? 0.55 : 0, this.ctx.currentTime, 0.4);
  }

  /** Call often. Writes the next few notes shortly before they are due. */
  update() {
    const now = this.ctx.currentTime;
    if (!this.playing) return;
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + 0.3) {
      this.write(this.next, this.step++);
      // Every other half beat comes a little late
      this.next += (BEAT / 2) * (this.step % 2 ? 1.14 : 0.86);
    }
  }

  private write(when: number, step: number) {
    const [bass, ...chord] = CHORDS[Math.floor(step / 8) % CHORDS.length];
    const half = step % 8;
    if (half === 0) for (const n of chord) this.play(note(n), when, BEAT * 3.8, 0.045, "triangle", 0.12);
    if (half === 0 || half === 3 || half === 5) this.play(note(bass), when, BEAT * 0.9, 0.16, "sine", 0.01);
    if (half === 2 || half === 6) this.play(190, when, 0.07, 0.05, "square", 0.001);
    if (half === 0 || half === 5) this.play(62, when, 0.16, 0.16, "sine", 0.001);
    const resting = Math.floor(step / 32) % 3 === 2;
    if (!resting && Math.random() < (half % 2 ? 0.28 : 0.5)) {
      this.at = Math.max(0, Math.min(TUNE.length - 1, this.at + Math.floor(Math.random() * 3) - 1));
      this.play(note(TUNE[this.at]), when, BEAT * (half % 2 ? 0.7 : 1.5), 0.055, "triangle", 0.015);
    }
  }

  private play(pitch: number, when: number, length: number, volume: number, type: OscillatorType, rise: number) {
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = pitch;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(volume, when + rise);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(gain).connect(this.out);
    osc.start(when);
    osc.stop(when + length + 0.02);
  }
}
