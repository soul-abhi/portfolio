/**
 * Builds the Design view's overworld: the eight places and the small
 * lantern-bearer who walks between them.
 *
 *   npm run art:overworld                   paint everything, rebuild the .aseprite files, export
 *   npm run art:overworld -- --export-only  export from the .aseprite files as they stand
 *
 * The second form keeps hand edits made in Aseprite; a full build repaints
 * every pixel. Assembly reuses the samurai's generic frames-to-sprite script.
 *
 * Needs Aseprite on PATH, or its path in ASEPRITE.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INK_HEX, type Grid } from './grid.ts';
import { FOOT, PLACE, PLACES, paintPlaces } from './places.ts';
import { BEARER_FOOT, BH, BW, LANTERN, bearerFrames } from './bearer.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LUA = join(root, 'tools', 'samurai', 'build.lua');
const OUT = join(root, 'src', 'layers');
const aseprite = process.env.ASEPRITE || 'aseprite';
const exportOnly = process.argv.includes('--export-only');

const places = paintPlaces();
const bearer = bearerFrames();

const tmp = mkdtempSync(join(tmpdir(), 'overworld-'));
try {
  sprite('places', PLACE, PLACE, places, PLACES.map((p, i) => ({ name: p.id, from: i * 2, to: i * 2 + 1 })));
  sprite('bearer', BW, BH, bearer.frames, bearer.tags);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const data = {
  places: { size: PLACE, foot: FOOT, ids: PLACES.map((p) => p.id) },
  bearer: {
    w: BW,
    h: BH,
    foot: BEARER_FOOT,
    lantern: LANTERN,
    sets: Object.fromEntries(bearer.tags.map((t) => [t.name, [t.from, t.to - t.from + 1, t.ms]])),
  },
};
writeFileSync(join(OUT, 'overworld.json'), JSON.stringify(data) + '\n');

function sprite(name: string, width: number, height: number, frames: Grid[], tags: Array<{ name: string; from: number; to: number }>): void {
  const art = join(root, 'art', `${name}.aseprite`);
  if (!exportOnly) {
    const enc = '0123456789abcdefghijklmnopqrstuvwxyz';
    const input = join(tmp, `${name}.json`);
    writeFileSync(
      input,
      JSON.stringify({
        width,
        height,
        frameMs: 100,
        palette: ['#00000000', ...INK_HEX],
        layers: ['art'],
        frames: frames.map((g) => [Array.from(g.d, (v) => enc[v]!).join('')]),
        tags: tags.map((t) => ({ name: t.name, from: t.from + 1, to: t.to + 1 })),
      }),
    );
    run(['-b', '--script-param', `input=${input}`, '--script-param', `output=${art}`, '--script', LUA]);
  }
  const sheet = join(OUT, `${name}.png`);
  run(['-b', art, '--sheet', sheet, '--sheet-type', 'horizontal', '--format', 'json-array', '--data', join(tmp, 'sheet.json')]);
  console.log(`${name}: ${frames.length} frames (${width}x${height}) -> ${sheet}`);
}

function run(args: string[]): void {
  execFileSync(aseprite, args, { stdio: ['ignore', 'inherit', 'inherit'] });
}
