'use client';

// Match sound, all synthesised in the browser (no audio files): crowd ambience
// that swells on big moments, the crack of the bat, stumps, and spoken voices
// for the commentator and players (text-to-speech with a different voice per character).

let ctx: AudioContext | null = null;
let crowdGain: GainNode | null = null;
let master: GainNode | null = null;
let enabled = true;

function noiseBuffer(c: AudioContext, seconds: number, pink = true): AudioBuffer {
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (!pink) { d[i] = w; continue; }
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
  }
  return buf;
}

/** Call from a tap (browsers only allow audio after a user gesture). */
export function startAudio() {
  if (typeof window === 'undefined') return;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.9 : 0;
      master.connect(ctx.destination);
      // Crowd: looping filtered noise with a slow murmur.
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, 4);
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.16;
      src.connect(lp).connect(crowdGain).connect(master);
      src.start();
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    /* sound is a nice-to-have */
  }
}

export function setSound(on: boolean) {
  enabled = on;
  if (master && ctx) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05);
  if (!on && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** The crowd roars (level 0..1), then settles. */
export function roar(level: number) {
  if (!ctx || !crowdGain) return;
  const t = ctx.currentTime;
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setTargetAtTime(0.16 + 0.75 * level, t, 0.12);
  crowdGain.gain.setTargetAtTime(0.16, t + 1.6 + level, 0.9);
}

function burst(freq: number, q: number, dur: number, gain: number, delay = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur + 0.05, false);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(bp).connect(g).connect(master);
  src.start(t);
}

/** Willow on leather: a sharp crack, louder for a cleaner hit. */
export function batCrack(strength: number, delayMs = 0) {
  burst(2600, 2.5, 0.09, 0.9 * strength, delayMs / 1000);
  burst(900, 1.5, 0.12, 0.5 * strength, delayMs / 1000);
}

export function stumpsHit() {
  burst(500, 4, 0.2, 0.9);
  burst(1400, 6, 0.15, 0.5, 0.03);
}

export function padThud() {
  burst(220, 1.2, 0.14, 0.7);
}

// ---------- Voices ----------

export interface Voice { lang: string; pitch: number; rate: number }

export const VOICES = {
  commentator: { lang: 'en-IN', pitch: 1.0, rate: 1.08 },
  umpire: { lang: 'en-GB', pitch: 0.85, rate: 0.95 },
  you: { lang: 'en-IN', pitch: 1.05, rate: 1.05 },
  teammate: { lang: 'en-IN', pitch: 0.92, rate: 1.0 },
} satisfies Record<string, Voice>;

/** Speak a line. `queue` waits for the current line; otherwise it interrupts. */
export function say(text: string, voice: Voice, opts: { queue?: boolean; onEnd?: () => void } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !enabled) {
    opts.onEnd?.();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    if (!opts.queue) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang;
    u.pitch = voice.pitch;
    u.rate = voice.rate;
    const voices = synth.getVoices();
    const v = voices.find((x) => x.lang === voice.lang) ?? voices.find((x) => x.lang.startsWith(voice.lang.slice(0, 2)));
    if (v) u.voice = v;
    let ended = false;
    const finish = () => { if (!ended) { ended = true; opts.onEnd?.(); } };
    u.onend = finish;
    u.onerror = finish;
    // Some browsers never fire onend: fall back on a reading-time estimate.
    window.setTimeout(finish, 900 + text.length * 75);
    synth.speak(u);
  } catch {
    opts.onEnd?.();
  }
}

export function soundOn() {
  return enabled;
}
