// STRIKE 3D — tiny synthesised sound effects (no audio assets needed).
export class Audio {
  constructor() {
    this.ctx = null;
    this.noise = null;
    this.enabled = true;
  }

  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      return true;
    } catch (e) {
      return false;
    }
  }

  burst({ dur = 0.12, gain = 0.5, freq = 1400, q = 0.8, type = 'lowpass', when = 0 }) {
    if (!this.enabled || !this.ensure()) return;
    try {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime + when;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filt = ctx.createBiquadFilter();
      filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt); filt.connect(g); g.connect(ctx.destination);
      src.start(t); src.stop(t + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  tone({ freq = 440, dur = 0.08, gain = 0.2, when = 0, type = 'square' }) {
    if (!this.enabled || !this.ensure()) return;
    try {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  shot() {
    this.burst({ dur: 0.11, gain: 0.55, freq: 1800, q: 0.6 });
    this.burst({ dur: 0.18, gain: 0.35, freq: 320, q: 0.9, when: 0.005 });
    this.tone({ freq: 90, dur: 0.09, gain: 0.25, type: 'sine' });
  }
  empty() { this.tone({ freq: 240, dur: 0.05, gain: 0.12, type: 'square' }); }
  reload() {
    this.tone({ freq: 300, dur: 0.05, gain: 0.12, when: 0.15 });
    this.tone({ freq: 210, dur: 0.06, gain: 0.12, when: 0.9 });
    this.tone({ freq: 420, dur: 0.05, gain: 0.14, when: 2.2 });
  }
  hit(head) { this.tone({ freq: head ? 1320 : 880, dur: 0.06, gain: 0.16, type: 'triangle' }); }
  kill() { this.tone({ freq: 660, dur: 0.09, gain: 0.18, type: 'triangle' }); this.tone({ freq: 990, dur: 0.12, gain: 0.16, type: 'triangle', when: 0.08 }); }
}
