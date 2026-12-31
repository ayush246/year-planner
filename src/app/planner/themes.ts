import { MONTH_COLORS } from './plans';

export type ThemeId = (typeof THEMES)[number]['id'] | 'custom';
type Pair = readonly [string, string];

/** Everything that a theme decides, for the page and for the 3D scene. */
export interface Theme {
  id: string;
  name: string;
  about: string;
  /** Boards, titles and accents, January to December. */
  months: readonly string[];
  /** Top and bottom of the daytime sky; without one it follows the seasons. */
  sky?: Pair;
  nightSky?: Pair;
  /** Which light it was made for. People can still choose the other. */
  light?: 'day' | 'night';
  /** Mixed into panels and menus. */
  tint: string;
  /** Changes the colours of the scenery: 1, 0 and white leave them alone. */
  grade: { saturation: number; lift: number; tint: string };
}

const PLAIN = { saturation: 1, lift: 0, tint: '#ffffff' };

export const THEMES = [
  {
    id: 'seasons',
    name: 'Seasons',
    about: 'Changes with the month',
    months: MONTH_COLORS,
    tint: '#ffffff',
    grade: { saturation: 0.76, lift: 0.02, tint: '#fffaf2' },
  },
  {
    id: 'studio',
    name: 'Studio',
    about: 'An architect’s model in slate',
    months: [
      '#34598c',
      '#3d6492',
      '#467096',
      '#4f7b98',
      '#5a8697',
      '#6a8f92',
      '#7d9489',
      '#8f927e',
      '#8a8377',
      '#74767c',
      '#586a83',
      '#415d88',
    ],
    sky: ['#c3ccd8', '#f1f3f6'],
    nightSky: ['#0a0e16', '#263041'],
    tint: '#eef1f5',
    grade: { saturation: 0.22, lift: 0.16, tint: '#f6f8fc' },
  },
  {
    id: 'candy',
    name: 'Candy',
    about: 'Pastels and pink skies',
    months: [
      '#8fb8f0',
      '#b9a2f2',
      '#f29ac4',
      '#ff9fb5',
      '#ffb59a',
      '#ffd07f',
      '#bfe08a',
      '#8fdcb4',
      '#7fd6d8',
      '#9cc3f5',
      '#c3a6f0',
      '#f0a0d8',
    ],
    sky: ['#f7a9d0', '#fdeff8'],
    nightSky: ['#3a1f55', '#8a4d8f'],
    tint: '#ffd3ea',
    grade: { saturation: 0.8, lift: 0.2, tint: '#fff0f8' },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    about: 'Golden light, plum shadows',
    months: [
      '#7a4a8c',
      '#93477f',
      '#ad4672',
      '#c44a62',
      '#d85a50',
      '#e87443',
      '#f29138',
      '#f0a93a',
      '#e28a3e',
      '#cc6547',
      '#a94e63',
      '#865080',
    ],
    sky: ['#8566b4', '#ffc489'],
    nightSky: ['#22123d', '#9c4a5e'],
    tint: '#ffd9b0',
    grade: { saturation: 0.95, lift: 0.02, tint: '#ffdcb8' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    about: 'Blues, teal and a touch of coral',
    months: [
      '#2f5fa8',
      '#2b74b8',
      '#1f8bbd',
      '#1b9fb4',
      '#25aea0',
      '#43b98a',
      '#f08a6c',
      '#ea7468',
      '#2aa3a8',
      '#2487b0',
      '#2c6fa6',
      '#33589a',
    ],
    sky: ['#1f93cc', '#d2f5f1'],
    nightSky: ['#04182f', '#125a78'],
    tint: '#bfe9f5',
    grade: { saturation: 0.9, lift: 0.03, tint: '#d3efff' },
  },
  {
    id: 'forest',
    name: 'Forest',
    about: 'Moss, bark and mist',
    months: [
      '#5d7f73',
      '#6b8a63',
      '#74984f',
      '#5f9a4c',
      '#4a8f4a',
      '#3f8052',
      '#7f9a3f',
      '#a3953c',
      '#b07f3c',
      '#a5663a',
      '#855a45',
      '#4f7363',
    ],
    sky: ['#86b39b', '#f1f4df'],
    nightSky: ['#0c1f1c', '#335a49'],
    tint: '#dbe8c4',
    grade: { saturation: 0.82, lift: 0, tint: '#eef0d2' },
  },
  {
    id: 'arcade',
    name: 'Arcade',
    about: 'Neon after dark',
    months: [
      '#3f8cff',
      '#7a5cff',
      '#b44dff',
      '#ff3fd0',
      '#ff4f8f',
      '#ff7a45',
      '#ffc02e',
      '#9be22d',
      '#27dd8c',
      '#1fd3d3',
      '#2fa8ff',
      '#6f6bff',
    ],
    sky: ['#5a2ec4', '#ff9ad5'],
    nightSky: ['#08031c', '#5a1a86'],
    light: 'night',
    tint: '#b48cff',
    grade: { saturation: 1.25, lift: 0, tint: '#dcc8ff' },
  },
  {
    id: 'paper',
    name: 'Paper',
    about: 'Quiet, almost without colour',
    months: [
      '#8c9099',
      '#8f8d98',
      '#8d9490',
      '#8b9688',
      '#93988a',
      '#a09a86',
      '#a69681',
      '#a58d7e',
      '#9f877e',
      '#96827f',
      '#8d8489',
      '#858a96',
    ],
    sky: ['#dedad2', '#f8f6f1'],
    nightSky: ['#17181b', '#3b3c42'],
    tint: '#efe8da',
    grade: { saturation: 0.1, lift: 0.18, tint: '#fdf7ec' },
  },
  {
    id: 'contrast',
    name: 'High contrast',
    about: 'Solid panels, strong lines',
    months: [
      '#1d3f9c',
      '#3b2f9c',
      '#0d6650',
      '#17652a',
      '#3c6100',
      '#6b5300',
      '#7f4300',
      '#8c3200',
      '#912016',
      '#8a1533',
      '#652280',
      '#1d3f9c',
    ],
    sky: ['#9fc4ea', '#ffffff'],
    nightSky: ['#000000', '#10131f'],
    tint: '#ffffff',
    grade: PLAIN,
  },
] as const satisfies readonly Theme[];

export const isThemeId = (id: unknown): id is ThemeId =>
  id === 'custom' || THEMES.some((t) => t.id === id);

/** A theme from one colour: its neighbours round the wheel give the other months. */
export function customTheme(color: string): Theme {
  const [h, s, l] = toHsl(color);
  const near = (turn: number, sat = s, light = l) => fromHsl(h + turn, sat, light);
  const body = Math.min(0.62, Math.max(0.4, l));
  return {
    id: 'custom',
    name: 'Your colour',
    about: 'Made from one you choose',
    months: MONTH_COLORS.map((_, i) => {
      // Furthest from the chosen colour in summer, and back again by December.
      const swing = Math.sin((i / 12) * Math.PI * 2);
      return near(swing * 34, s, body + 0.05 * Math.cos((i / 12) * Math.PI * 2));
    }),
    sky: [near(-8, Math.min(s, 0.62), 0.66), near(14, Math.min(s, 0.6), 0.94)],
    nightSky: [near(-8, Math.min(s, 0.55), 0.1), near(10, Math.min(s, 0.45), 0.32)],
    tint: near(0, Math.min(s, 0.7), 0.86),
    grade: { saturation: 0.92, lift: 0.04, tint: near(0, Math.min(s, 0.8), 0.95) },
  };
}

export const themeOf = (id: ThemeId, color: string): Theme =>
  id === 'custom' ? customTheme(color) : THEMES.find((t) => t.id === id)!;

/** Degrees, and shares from 0 to 1. */
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const channel = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
