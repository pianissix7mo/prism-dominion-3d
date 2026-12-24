// Procedural Web Audio Synthesizer — zero external audio assets, Node-safe.

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let wet: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const MUTE_KEY = 'prism_dominion_muted';
let muted = false;
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    muted = window.localStorage.getItem(MUTE_KEY) === '1';
  }
} catch {
  muted = false;
}
const last: Record<string, number> = {};
let killIdx = 0;
const pent = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

function init(): void {
  if (typeof window === 'undefined') return;
  if (ac) {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return;
  }
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try {
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.52;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    master.connect(comp).connect(ac.destination);
    const len = Math.floor(ac.sampleRate * 1.2);
    const ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.1);
      }
    }
    const conv = ac.createConvolver();
    conv.buffer = ir;
    wet = ac.createGain();
    wet.gain.value = 0.22;
    wet.connect(conv).connect(master);
    noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.4), ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  } catch {
    ac = null;
  }
}

function ok(key: string, gap: number): boolean {
  if (!ac || muted || ac.state !== 'running') return false;
  const t = ac.currentTime;
  if (t - (last[key] ?? -9) < gap) return false;
  last[key] = t;
  return true;
}

function tone(
  f: number,
  dur: number,
  vol = 0.16,
  type: OscillatorType = 'sine',
  delay = 0,
  fEnd: number | null = null,
  useWet = true,
): void {
  if (!ac || muted || !master) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (fEnd) o.frequency.exponentialRampToValueAtTime(Math.max(28, fEnd), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  if (useWet && wet) g.connect(wet);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(
  freq: number,
  Q: number,
  dur: number,
  vol = 0.18,
  type: BiquadFilterType = 'bandpass',
): void {
  if (!ac || muted || !noiseBuf || !master) return;
  const t = ac.currentTime;
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.1);
  s.stop(t + dur + 0.02);
}

function chord(freqs: number[], gap = 0.06, dur = 1.1, vol = 0.11): void {
  freqs.forEach((f, i) => {
    tone(f, dur, vol, 'sine', i * gap);
    tone(f * 2.005, dur * 0.45, vol * 0.25, 'triangle', i * gap + 0.008);
  });
}

export const Sound = {
  init,
  isMuted: () => muted,
  toggleMute(): boolean {
    muted = !muted;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
    init();
    if (master && ac) {
      master.gain.setTargetAtTime(muted ? 0 : 0.52, ac.currentTime, 0.015);
    }
    if (!muted) tone(659.25, 0.1, 0.08);
    return muted;
  },
  place(q: number) {
    if (!ok('p', 0.04)) return;
    noise(2400, 2.2, 0.035, 0.35);
    tone(390 + q * 75, 0.1, 0.18, 'sine', 0, 310 + q * 60);
    tone(1560 + q * 310, 0.2, 0.045, 'sine', 0.01);
  },
  autoPlace(n: number) {
    if (!ok('ap', 0.08)) return;
    chord([440, 523.25, 659.25, 783.99, 1046.5].slice(0, Math.max(2, n)), 0.045, 0.55, 0.1);
  },
  invalid() {
    if (!ok('bad', 0.06)) return;
    noise(480, 1.5, 0.06, 0.3);
    tone(140, 0.1, 0.18, 'triangle', 0, 92, false);
  },
  chisel() {
    if (!ok('ch', 0.06)) return;
    noise(1400, 1.2, 0.12, 0.42);
    tone(190, 0.14, 0.18, 'sine', 0, 88, false);
  },
  keep() {
    if (!ok('kp', 0.05)) return;
    noise(460, 1.3, 0.08, 0.28);
    chord([392, 587.33], 0.055, 0.55, 0.12);
  },
  reroll() {
    if (!ok('rr', 0.05)) return;
    chord([587.33, 739.99, 880, 1174.66], 0.035, 0.35, 0.09);
  },
  starUp() {
    if (!ok('st', 0.05)) return;
    noise(3600, 2.5, 0.04, 0.25);
    chord([659.25, 880, 1318.5, 1760], 0.045, 0.65, 0.11);
  },
  stun() {
    if (!ok('stn', 0.09)) return;
    noise(180, 0.9, 0.18, 0.3, 'lowpass');
    tone(95, 0.16, 0.2, 'triangle', 0, 48, false);
  },
  mirrorBoom() {
    if (!ok('mb', 0.09)) return;
    noise(3200, 1.4, 0.16, 0.26);
    tone(135, 0.28, 0.22, 'sawtooth', 0, 52);
  },
  stormZap() {
    if (!ok('sz', 0.08)) return;
    noise(4600, 0.9, 0.06, 0.15, 'highpass');
    tone(880, 0.07, 0.05, 'triangle', 0, 420);
  },
  overdrive() {
    if (!ok('od', 0.1)) return;
    tone(220, 0.45, 0.18, 'sawtooth', 0, 880);
    chord([440, 659.25, 880, 1318.5], 0.04, 0.9, 0.12);
  },
  orbital() {
    if (!ok('ob', 0.1)) return;
    noise(140, 0.7, 0.6, 0.52, 'lowpass');
    tone(110, 0.9, 0.32, 'triangle', 0, 42);
    chord([146.8, 293.66, 587.33, 1174.66], 0.05, 1.3, 0.13);
  },
  combine(steps: number) {
    if (!ok('cb', 0.05)) return;
    chord(
      steps >= 2 ? [392, 493.88, 587.33, 783.99, 987.77] : [392, 493.88, 587.33, 739.99],
      0.06,
      1.1,
      0.12,
    );
  },
  fuse(tier: string) {
    if (!ok('fs', 0.08)) return;
    if (tier === 'immortal') {
      tone(44, 3.2, 0.38, 'triangle', 0, 36);
      noise(180, 0.7, 0.7, 0.48, 'lowpass');
      chord([146.83, 220, 293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66, 1479.98, 1760], 0.06, 3.2, 0.12);
    } else if (tier === 'eternal') {
      tone(55, 2.4, 0.34, 'triangle', 0, 44);
      noise(220, 0.8, 0.5, 0.42, 'lowpass');
      chord([220, 329.63, 440, 554.37, 659.25, 880, 1108.73, 1318.51, 1760], 0.065, 2.6, 0.12);
    } else if (tier === 'mythic') {
      tone(73.4, 1.8, 0.24, 'triangle');
      chord([293.66, 440, 554.37, 659.25, 880, 1174.66, 1479.98], 0.07, 2.1, 0.12);
    } else {
      tone(98, 1.4, 0.2, 'triangle');
      chord([293.66, 440, 554.37, 659.25, 987.77], 0.07, 1.5, 0.11);
    }
  },
  coin() {
    if (!ok('cn', 0.05)) return;
    tone(1318.5, 0.12, 0.09);
    tone(1760, 0.28, 0.09, 'sine', 0.055);
  },
  upgrade() {
    if (!ok('up', 0.05)) return;
    chord([440, 554.37, 659.25, 880], 0.05, 0.75, 0.1);
  },
  wave(isBoss: boolean, isFly: boolean) {
    if (!ok('wv', 0.1)) return;
    if (isBoss) {
      tone(73.4, 1.5, 0.34, 'triangle');
      tone(110, 1.4, 0.18, 'triangle', 0.22);
      tone(146.8, 1.3, 0.12, 'sawtooth', 0.45);
    } else if (isFly) {
      tone(587.3, 0.2, 0.08, 'sine', 0, 880);
      tone(784, 0.26, 0.07, 'sine', 0.09, 1046);
    } else {
      chord([220, 329.63], 0.1, 0.7, 0.13);
    }
  },
  hit(kind: string, isCrit: boolean) {
    if (isCrit) {
      if (ok('cr', 0.08)) {
        tone(2240, 0.16, 0.07);
        noise(5200, 3, 0.03, 0.14);
      }
      return;
    }
    if (!ok('h_' + kind, 0.075) || !ok('h_all', 0.032)) return;
    if (kind === 'immortal_sovereign') {
      noise(240, 0.8, 0.16, 0.25, 'lowpass');
      tone(880, 0.12, 0.07, 'triangle', 0, 1320);
    } else if (
      kind === 'pearl' ||
      kind === 'lunar_ricochet' ||
      kind === 'lunar_eclipse_halo' ||
      kind === 'primordial_eclipse'
    ) {
      tone(1380, 0.12, 0.05, 'sine', 0, 1760);
    } else if (
      kind === 'ruby' ||
      kind === 'magma_heart' ||
      kind === 'solar_cataclysm' ||
      kind === 'amber_guillotine' ||
      kind === 'solar_amber_dynasty'
    ) {
      noise(240, 0.9, 0.14, 0.26, 'lowpass');
      tone(105, 0.11, 0.14, 'sine', 0, 58, false);
    } else if (
      kind === 'voltaic_core' ||
      kind === 'celestial_arbiter' ||
      kind === 'genesis_omniprism' ||
      kind === 'storm_beacon'
    ) {
      noise(4200, 0.8, 0.07, 0.14, 'highpass');
      tone(980, 0.08, 0.04, 'triangle', 0, 540);
    } else if (
      kind === 'obsidian_hammer' ||
      kind === 'abyssal_judge' ||
      kind === 'ragnarok_monolith'
    ) {
      noise(200, 0.9, 0.16, 0.26, 'lowpass');
      tone(96, 0.15, 0.16, 'triangle', 0, 50, false);
    } else {
      noise(2200, 4, 0.025, 0.08);
    }
  },
  kill(isBoss: boolean) {
    if (isBoss) {
      noise(150, 0.7, 0.55, 0.44, 'lowpass');
      if (ok('kb', 0.1)) chord([146.8, 220, 293.66, 440, 587.33], 0.06, 1.4, 0.15);
      return;
    }
    if (!ok('kl', 0.06)) return;
    killIdx = (killIdx + 1 + ((Math.random() * 2) | 0)) % pent.length;
    tone(pent[killIdx], 0.18, 0.08, 'triangle');
  },
  leak() {
    if (ok('lk', 0.12)) {
      tone(196, 0.25, 0.24, 'triangle', 0, 146);
      tone(146, 0.35, 0.22, 'triangle', 0.12, 98);
    }
  },
  clear() {
    if (ok('cl', 0.1)) chord([440, 554.37, 659.25], 0.075, 0.85, 0.1);
  },
  end(win: boolean) {
    if (ok('en', 0.1)) {
      if (win) chord([293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66], 0.11, 2.2, 0.12);
      else chord([293.66, 233.08, 174.61, 146.83], 0.2, 1.5, 0.13);
    }
  },
};
