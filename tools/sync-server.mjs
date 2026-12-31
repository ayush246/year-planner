// Starts the sync server, which also serves the built app: npm run sync
// Add "-- --http 0.0.0.0:8090" to let other devices on the network in.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const server = join(root, 'server');

/** Winget puts programs where only a newly opened terminal finds them. */
function find() {
  if (spawnSync('pocketbase', ['--version']).status === 0) return 'pocketbase';
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Microsoft/WinGet/Packages');
  const folder =
    existsSync(packages) && readdirSync(packages).find((n) => n.startsWith('PocketBase.'));
  return folder ? join(packages, folder, 'pocketbase.exe') : null;
}

const program = find();
if (!program) {
  console.error('PocketBase is not installed. Get it with: winget install PocketBase.PocketBase');
  process.exit(1);
}
const app = join(root, 'dist/app/browser');
if (!existsSync(app)) console.warn('Only syncing for now. To serve the app too: npm run build:app');

const run = spawn(
  program,
  [
    'serve',
    `--dir=${process.env.PLANNER_DATA ?? join(server, 'pb_data')}`,
    `--migrationsDir=${join(server, 'pb_migrations')}`,
    `--hooksDir=${join(server, 'pb_hooks')}`,
    `--publicDir=${app}`,
    '--automigrate=false',
    '--dev=false',
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit' },
);
run.on('exit', (code) => process.exit(code ?? 0));
// Lets another program stop it by closing its input.
if (!process.stdin.isTTY) process.stdin.on('end', () => run.kill()).resume();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => run.kill(signal));
