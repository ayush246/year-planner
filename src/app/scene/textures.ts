import * as THREE from 'three';
import { MONTHS, WEEKDAYS } from '../planner/dates';

export const INK = '#1d2433';
const FONT = '"Inter Variable", system-ui, sans-serif';

/** Canvas text needs its font in memory before the first draw. */
export async function fontsReady(): Promise<void> {
  try {
    await document.fonts.load(`600 40px ${FONT}`);
  } catch {
    // The fallback font will do.
  }
}

/** White or ink, whichever reads better on the colour. */
export function textOn(color: string): string {
  const { r, g, b } = new THREE.Color(color);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const onWhite = 1.05 / (luminance + 0.05);
  const onInk = (luminance + 0.05) / (0.017 + 0.05);
  return onWhite >= onInk ? '#ffffff' : INK;
}

function drawTexture(
  width: number,
  height: number,
  anisotropy: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Many short words, all cut from one texture. */
export interface Atlas {
  /** For instanced planes, which say in the attribute `cell` which word they show. */
  material: THREE.MeshBasicMaterial;
  cell(n: number): [number, number];
}

/** Day numbers: the nth cell says n. */
export function numberAtlas(anisotropy: number): Atlas {
  return atlas(
    Array.from({ length: 32 }, (_, n) => (n ? String(n) : '')),
    8,
    128,
    anisotropy,
  );
}

/** Short names of the months, in cells twice as wide as high. */
export function monthAtlas(anisotropy: number): Atlas {
  return atlas(
    MONTHS.map((name) => name.slice(0, 3)),
    3,
    256,
    anisotropy,
  );
}

/** Words in white, so that each can be tinted. */
function atlas(words: string[], columns: number, width: number, anisotropy: number): Atlas {
  const rows = Math.ceil(words.length / columns);
  const height = 128;
  const map = drawTexture(columns * width, rows * height, anisotropy, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 88px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    words.forEach((word, n) => {
      ctx.fillText(word, ((n % columns) + 0.5) * width, (Math.floor(n / columns) + 0.54) * height);
    });
  });
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cell;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>\nvMapUv = (uv + cell) / vec2(${columns}.0, ${rows}.0);`,
      );
  };
  material.customProgramCacheKey = () => `atlas ${columns} ${rows}`;
  // Texture v runs upwards, canvas y downwards.
  const cell = (n: number): [number, number] => [n % columns, rows - 1 - Math.floor(n / columns)];
  return { material, cell };
}

/** The row of weekday names, seven cells wide and half a cell high. */
export function weekdayTexture(
  color: string,
  weekStart: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const unit = 128;
  return drawTexture(7 * unit, unit / 2, anisotropy, (ctx) => {
    ctx.fillStyle = textOn(color);
    ctx.font = `600 38px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 7; i++) {
      ctx.fillText(WEEKDAYS[(i + weekStart) % 7], (i + 0.5) * unit, unit / 4 + 2);
    }
  });
}

/** A plan's title, on up to two lines, to lie on top of its block. */
export function planLabel(title: string, color: string, aspect: number): THREE.CanvasTexture {
  const height = 112;
  const width = height * aspect;
  return drawTexture(width, height, 8, (ctx) => {
    ctx.fillStyle = textOn(color);
    ctx.font = `600 38px ${FONT}`;
    ctx.textBaseline = 'middle';
    const lines = wrap(ctx, title, width - 16);
    lines.forEach((line, i) => {
      ctx.fillText(line, 8, height / 2 + 2 + (i - (lines.length - 1) / 2) * 42);
    });
  });
}

/** A notice as it hangs on the board: large writing for a short one, small for a long one. */
export function paperTexture(text: string, color: string): THREE.CanvasTexture {
  const size = 384;
  return drawTexture(size, size, 8, (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    const words = text.split(/\s+/).join(' ');
    for (let font = 88; ; font -= 6) {
      ctx.font = `600 ${font}px ${FONT}`;
      const lines = fill(ctx, words, size - 56);
      const room = Math.floor((size - 80) / (font * 1.12));
      const last = font <= 34;
      const fits = lines.every((line) => ctx.measureText(line).width <= size - 56);
      if (!last && (lines.length > room || !fits)) continue;
      lines.slice(0, room).forEach((line, i) => {
        ctx.fillText(line, 28, 72 + (i + 0.4) * font * 1.12, size - 56);
      });
      return;
    }
  });
}

function fill(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`;
    if (lines.length && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const fits = (s: string) => ctx.measureText(s).width <= width;
  const clip = (s: string) => {
    if (fits(s)) return s;
    const chars = [...s];
    while (chars.length && !fits(chars.join('') + '…')) chars.pop();
    return chars.join('').trimEnd() + '…';
  };
  if (fits(text)) return [text];
  const words = text.split(/\s+/);
  let first = words.shift()!;
  while (words.length && fits(`${first} ${words[0]}`)) first += ` ${words.shift()}`;
  return words.length ? [clip(first), clip(words.join(' '))] : [clip(first)];
}
