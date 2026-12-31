// Turns the icon from Blender into the sizes that installed apps need. Needs ffmpeg on the PATH.
import { execFileSync } from 'node:child_process';

const FROM = 'public/icons/icon.png';
const make = (size, name, filter) =>
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    FROM,
    '-vf',
    filter,
    '-frames:v',
    '1',
    `public/icons/${name}.png`,
  ]);

for (const size of [192, 512]) make(size, `icon-${size}`, `scale=${size}:${size}:flags=lanczos`);
// Phones cut these to their own shape, so they get a background and room around the edge.
const sky =
  'color=c=0xbfe0f7:s=512x512[bg];[0]scale=400:400:flags=lanczos[fg];[bg][fg]overlay=56:56:shortest=1';
make(512, 'maskable-512', sky);
make(180, 'apple-touch', `${sky},scale=180:180`);
