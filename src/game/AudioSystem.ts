/**
 * Game sound effects only — wind, drivetrain, wall-grind scrape and
 * feedback cues (bell / checkpoint / crash). The music synth was
 * removed entirely at the user's request: no tracks, no scheduler,
 * no music buses.
 */
export class AudioSystem {
  private context?: AudioContext;
  private master?: GainNode;
  private windGain?: GainNode;
  private windFilter?: BiquadFilterNode;
  private drivetrainGain?: GainNode;
  private drivetrainOsc?: OscillatorNode;
  private muted = false;
  private lastClick = 0;
  private scrapeGain?: GainNode;
  private scrapeFilter?: BiquadFilterNode;

  private ensure() {
    if (this.context) {
      if (this.context.state === "suspended") void this.context.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);

    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 650;
    this.windFilter.Q.value = 0.65;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    this.drivetrainOsc = ctx.createOscillator();
    this.drivetrainOsc.type = "triangle";
    this.drivetrainOsc.frequency.value = 45;
    this.drivetrainGain = ctx.createGain();
    this.drivetrainGain.gain.value = 0;
    const driveFilter = ctx.createBiquadFilter();
    driveFilter.type = "lowpass";
    driveFilter.frequency.value = 180;
    this.drivetrainOsc.connect(driveFilter).connect(this.drivetrainGain).connect(this.master);
    this.drivetrainOsc.start();

    // raw white-noise buffer for the scrape loop
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // wall-grinding loop: band-passed noise whose pitch/crackle follows
    // how hard the bike is scraping the kerb
    const scrapeSrc = ctx.createBufferSource();
    scrapeSrc.buffer = nb;
    scrapeSrc.loop = true;
    this.scrapeFilter = ctx.createBiquadFilter();
    this.scrapeFilter.type = "bandpass";
    this.scrapeFilter.frequency.value = 1700;
    this.scrapeFilter.Q.value = 0.85;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    scrapeSrc.connect(this.scrapeFilter).connect(this.scrapeGain).connect(this.master);
    scrapeSrc.start();
  }

  unlock() {
    this.ensure();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.context.currentTime, 0.04);
    }
  }

  update(speed: number, pedaling: boolean, phase: string) {
    if (!this.context || !this.windGain || !this.drivetrainGain || !this.drivetrainOsc || !this.windFilter) return;
    const now = this.context.currentTime;
    const active = phase === "playing" || phase === "countdown";
    // wind stays a whisper under the action: low gain cap, low band,
    // slow tracking
    this.windGain.gain.setTargetAtTime(active ? Math.min(0.085, Math.max(0, speed - 3) * 0.005) : 0, now, 0.3);
    this.windFilter.frequency.setTargetAtTime(450 + speed * 24, now, 0.3);
    this.drivetrainGain.gain.setTargetAtTime(active ? (pedaling && speed > 0.4 ? 0.014 : 0.002) : 0, now, 0.08);
    this.drivetrainOsc.frequency.setTargetAtTime(34 + speed * 4.2, now, 0.06);
    if (active && pedaling && speed > 1 && now - this.lastClick > Math.max(0.12, 0.5 - speed * 0.018)) {
      this.lastClick = now;
      this.tick(0.006, 0.015);
    }
  }

  private tick(volume: number, duration: number) {
    if (!this.context || !this.master) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = "square";
    osc.frequency.value = 900;
    gain.gain.setValueAtTime(volume, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.context.currentTime + duration);
    osc.connect(gain).connect(this.master);
    osc.start();
    osc.stop(this.context.currentTime + duration);
  }

  bell() {
    this.ensure();
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    [1320, 1760, 2210].forEach((frequency, index) => {
      const osc = this.context!.createOscillator();
      const gain = this.context!.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, now);
      osc.frequency.exponentialRampToValueAtTime(frequency * 0.96, now + 0.7);
      gain.gain.setValueAtTime(0.1 / (index + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      osc.connect(gain).connect(this.master!);
      osc.start(now);
      osc.stop(now + 0.8);
    });
  }

  checkpoint() {
    this.ensure();
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    [523.25, 659.25, 783.99].forEach((frequency, i) => {
      const osc = this.context!.createOscillator();
      const gain = this.context!.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      const start = now + i * 0.07;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      osc.connect(gain).connect(this.master!);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }

  crash() {
    this.ensure();
    if (!this.context || !this.master) return;
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 750;
    const gain = ctx.createGain();
    gain.gain.value = 0.32;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
  }

  /** Continuous weld/grind scrape level 0..1 (0 = silent). */
  setScrape(level: number) {
    if (!this.context || !this.scrapeGain || !this.scrapeFilter) return;
    const t = this.context.currentTime;
    const crackle = level > 0.02 ? 0.7 + Math.random() * 0.6 : 1;
    const g = Math.min(0.4, level * 0.42 * crackle);
    this.scrapeGain.gain.setTargetAtTime(g, t, 0.03);
    this.scrapeFilter.frequency.setTargetAtTime(1050 + level * 2500 + Math.random() * 600, t, 0.03);
  }

  dispose() {
    if (this.context) void this.context.close();
    this.context = undefined;
  }
}
