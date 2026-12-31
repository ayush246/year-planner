// Makes every sound in public/sounds from scratch: `npm run sounds`. Needs ffmpeg on the PATH.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const RATE = 44100;
const OUT = 'public/sounds';
const TAU = Math.PI * 2;
let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const between = (low, high) => low + (high - low) * random();
const make = (seconds) => new Float32Array(Math.round(seconds * RATE));

/** Adds a note that dies away. `partials` are [ratio, loudness, how much faster it fades]. */
function strike(out, at, pitch, loud, decay, partials = [[1, 1, 1]], bend = 0) {
  const start = Math.round(at * RATE);
  for (const [ratio, level, faster] of partials) {
    let phase = 0;
    for (let i = 0; i < decay * 6 * RATE; i++) {
      const t = i / RATE;
      phase += (TAU * pitch * ratio * (1 + bend * Math.exp(-t * 40))) / RATE;
      const k = loud * level * Math.min(1, t * 600) * Math.exp((-t * faster) / decay);
      out[(start + i) % out.length] += Math.sin(phase) * k;
    }
  }
}

/** Noise that keeps to a band: `cutoff` and `body` are functions of time. */
function noise(out, cutoff, body, high = 0) {
  let low = 0;
  let lower = 0;
  let base = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const k = 1 - Math.exp((-TAU * cutoff(t)) / RATE);
    low += k * (random() * 2 - 1 - low);
    lower += k * (low - lower);
    base += (1 - Math.exp((-TAU * high) / RATE)) * (lower - base);
    out[i] += (lower - (high ? base : 0)) * body(t);
  }
}

/** Folds the end over the start, so that the sound can go round for ever. */
function loop(long, overlap) {
  const cross = Math.round(overlap * RATE);
  const out = long.slice(0, long.length - cross);
  for (let i = 0; i < cross; i++) {
    const k = i / cross;
    out[i] = long[i] * Math.sqrt(k) + long[out.length + i] * Math.sqrt(1 - k);
  }
  return out;
}

const WOOD = [
  [1, 1, 1],
  [3.9, 0.35, 3],
  [9.2, 0.12, 6],
];
const BELL = [
  [1, 1, 1],
  [2.76, 0.3, 1.8],
  [5.4, 0.12, 3],
];

const effects = {
  pick: () => {
    const out = make(0.3);
    strike(out, 0, 620, 0.5, 0.03, WOOD, -0.35);
    return out;
  },
  drop: () => {
    const out = make(0.5);
    strike(out, 0, 150, 0.8, 0.05, WOOD, 0.6);
    strike(out, 0, 420, 0.25, 0.025, WOOD);
    return out;
  },
  add: () => {
    const out = make(1.3);
    [523.25, 659.25, 783.99].forEach((f, i) => strike(out, i * 0.075, f, 0.32, 0.14, WOOD));
    return out;
  },
  done: () => {
    const out = make(1.8);
    strike(out, 0, 880, 0.25, 0.2, BELL);
    strike(out, 0.09, 1318.5, 0.25, 0.26, BELL);
    return out;
  },
  remove: () => {
    const out = make(0.7);
    strike(out, 0, 392, 0.4, 0.07, WOOD);
    strike(out, 0.09, 294, 0.4, 0.09, WOOD);
    return out;
  },
  alert: () => {
    const out = make(2.4);
    [783.99, 1046.5, 783.99].forEach((f, i) => strike(out, i * 0.2, f, 0.3, 0.3, BELL));
    return out;
  },
  fly: () => {
    const out = make(1);
    noise(
      out,
      (t) => 300 + 1500 * Math.sin(Math.PI * t) ** 2,
      (t) => 1.6 * Math.sin(Math.PI * t) ** 2,
      150,
    );
    return out;
  },
  paper: () => {
    const out = make(0.28);
    noise(
      out,
      () => 5200,
      (t) => 0.9 * Math.sin((Math.PI * t) / 0.28) ** 1.5,
      1400,
    );
    return out;
  },
};

const gusts = (a, b) => (t) =>
  0.55 + 0.3 * Math.sin((TAU * t) / a) + 0.15 * Math.sin((TAU * t) / b + 1);

function bird(out, at, base, loud) {
  const kind = Math.floor(random() * 3);
  const notes = 2 + Math.floor(random() * 4);
  for (let n = 0; n < notes; n++) {
    const start = Math.round((at + n * (0.13 + 0.05 * kind)) * RATE);
    const length = Math.round((0.06 + 0.04 * random()) * RATE);
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const k = i / length;
      const sweep = [1 + 0.25 * k, 1.25 - 0.3 * k, 1 + 0.12 * Math.sin(k * 25)][kind];
      phase += (TAU * base * sweep) / RATE;
      out[(start + i) % out.length] += Math.sin(phase) * loud * Math.sin(Math.PI * k) ** 2;
    }
  }
}

function crickets(out, pitch, loud, every, offset) {
  for (let at = offset; at < out.length / RATE - 0.3; at += every) {
    for (let n = 0; n < 4; n++) {
      const start = Math.round((at + n * 0.045) * RATE);
      for (let i = 0; i < 0.032 * RATE; i++) {
        const k = i / (0.032 * RATE);
        out[start + i] += Math.sin((TAU * pitch * i) / RATE) * loud * Math.sin(Math.PI * k) ** 2;
      }
    }
  }
}

const backgrounds = {
  winter: () => {
    const out = make(26);
    noise(
      out,
      (t) => 380 + 260 * gusts(9, 5.3)(t),
      (t) => 1.5 * gusts(9, 5.3)(t),
      90,
    );
    for (let i = 0; i < 7; i++) {
      strike(out, 1 + i * 3.4 + random(), 1568 * [1, 1.122, 1.335, 1.498][i % 4], 0.018, 0.6, BELL);
    }
    return loop(out, 4);
  },
  spring: () => {
    const out = make(28);
    noise(
      out,
      () => 700,
      (t) => 0.35 * gusts(11, 6)(t),
      150,
    );
    for (let i = 0; i < 26; i++)
      bird(out, between(0, 26), between(2300, 4300), between(0.02, 0.07));
    return loop(out, 4);
  },
  summer: () => {
    const out = make(28);
    const wave = (t) => Math.max(0, Math.sin((TAU * t) / 8)) ** 1.6;
    noise(
      out,
      (t) => 500 + 1500 * wave(t),
      (t) => 0.25 + 0.95 * wave(t),
      120,
    );
    for (let i = 0; i < 6; i++) bird(out, between(0, 26), between(1500, 2100), 0.02);
    return loop(out, 4);
  },
  autumn: () => {
    const out = make(26);
    noise(
      out,
      (t) => 500 + 500 * gusts(8, 4.7)(t),
      (t) => 1.1 * gusts(8, 4.7)(t),
      110,
    );
    const rustle = make(26);
    noise(
      rustle,
      () => 6500,
      (t) => 0.4 * Math.max(0, gusts(6, 2.1)(t) - 0.55),
      2500,
    );
    rustle.forEach((v, i) => (out[i] += v * (0.4 + 0.6 * random())));
    return loop(out, 4);
  },
  night: () => {
    const out = make(26);
    noise(
      out,
      () => 300,
      () => 0.5,
      70,
    );
    crickets(out, 4300, 0.03, 0.62, 0.1);
    crickets(out, 3900, 0.018, 0.83, 0.3);
    for (const at of [6, 7, 18.5])
      strike(
        out,
        at,
        370,
        0.035,
        0.18,
        [
          [1, 1, 1],
          [2, 0.1, 1],
        ],
        0.08,
      );
    return loop(out, 4);
  },
  rain: () => {
    const out = make(24);
    noise(
      out,
      () => 6000,
      () => 0.35,
      900,
    );
    noise(
      out,
      () => 500,
      () => 0.5,
      100,
    );
    for (let i = 0; i < 260; i++)
      strike(
        out,
        between(0, 23.5),
        between(900, 2600),
        between(0.004, 0.02),
        0.012,
        [[1, 1, 1]],
        0.4,
      );
    return loop(out, 4);
  },
};

function save(name, samples, loudness, bitrate, formats) {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const scaled = samples.map((v) => (v / peak) * loudness);
  for (const [end, codec] of formats) {
    const args = ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', RATE, '-ac', 1, '-i', '-'];
    args.push('-c:a', codec, '-b:a', bitrate, `${OUT}/${name}.${end}`);
    const run = spawnSync('ffmpeg', args.map(String), { input: Buffer.from(scaled.buffer) });
    if (run.status) throw new Error(run.stderr?.toString() || 'ffmpeg is not on the PATH');
  }
}

const MP3 = ['mp3', 'libmp3lame'];
// Goes round without a gap, which MP3 cannot; that is only for browsers without Opus.
const OPUS = ['webm', 'libopus'];

mkdirSync(OUT, { recursive: true });
for (const [name, sound] of Object.entries(effects)) save(name, sound(), 0.8, '64k', [MP3]);
for (const [name, sound] of Object.entries(backgrounds))
  save(name, sound(), 0.6, '56k', [OPUS, MP3]);
