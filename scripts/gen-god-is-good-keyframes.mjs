#!/usr/bin/env node
// Keyframes for "God Is Good" music video — first 30s (garden of the frozen).
// These are the i2v START frames MiniMax Hailuo-02 animates once a rail is funded
// (Fal FAL_KEY, or MiniMax account balance). Ideogram v3, 16:9, REALISTIC.
// Cast: absolutely beautiful + gorgeous + multi-cultural. Violence IMPLIED (cap-safe).
//   node scripts/gen-god-is-good-keyframes.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const execFileP = promisify(execFile);

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'scripts/films/god-is-good/keyframes');
await mkdir(OUT, { recursive: true });
const KEY = (await execFileP('/Users/Apple/.local/bin/get-secret', ['IDEOGRAM_API_KEY'])).stdout.trim();
if (!KEY) { console.error('no IDEOGRAM_API_KEY'); process.exit(1); }

const GRAIN = '35mm film grain, cinematic color grade, A24 fairytale-horror, ultra-detailed, shot on film';
const SHOTS = [
  { id: 'shot1-garden', prompt: `Cinematic wide establishing shot of an eerie, beautiful overgrown cottage garden at blue-hour dusk, crowded with weathered ceramic garden gnomes half-hidden among roses, ivy and drifting fog; volumetric mist, moody teal and warm amber light, painterly, no people. ${GRAIN}` },
  { id: 'shot2-couple', prompt: `Cinematic night shot in an elegant moonlit garden: an absolutely stunning multicultural couple — a gorgeous dark-skinned Black woman in a flowing emerald silk gown beside a strikingly handsome East Asian man in a tailored charcoal suit; quiet charged tension between them, one weathered garden gnome watching from the flowerbed; soft rim moonlight, shallow depth of field. ${GRAIN}` },
  { id: 'shot3-sin', prompt: `Film-noir cinematic shot, foggy moonlit garden: a beautiful, elegantly dressed figure in dramatic silhouette raises a dark shadowed hand over another graceful figure — strictly IMPLIED menace, absolutely no blood and no gore; a ceramic garden gnome watches in the foreground; cold blue moonlight, deep chiaroscuro, dread. ${GRAIN}` },
  { id: 'shot4-freeze', prompt: `Cinematic close-up: a gorgeous person's beautiful face and shoulder mid-gasp as their skin turns to pale grey stone and silver frost, delicate cracks and crystalline ice spreading, transforming into a glazed porcelain garden gnome; ethereal, eerie, magical, teal and silver palette. ${GRAIN}` },
  { id: 'shot5-newgnome', prompt: `Cinematic wide shot at misty dawn: a brand-new pale stone garden gnome — unmistakably once a beautiful person, frozen mid-gesture — now standing among weathered older gnomes in an overgrown garden; soft golden sunrise through fog, melancholy, painterly. ${GRAIN}` }
];

async function gen({ id, prompt }) {
  const form = new FormData();
  form.set('prompt', prompt);
  form.set('aspect_ratio', '16x9');
  form.set('rendering_speed', 'QUALITY');
  form.set('num_images', '1');
  form.set('magic_prompt', 'OFF');
  form.set('style_type', 'REALISTIC');
  const res = await fetch('https://api.ideogram.ai/v1/ideogram-v3/generate', { method: 'POST', headers: { 'Api-Key': KEY }, body: form });
  const j = await res.json();
  const url = j?.data?.[0]?.url;
  if (!url) throw new Error(`${id}: no url — ${JSON.stringify(j).slice(0, 200)}`);
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  const path = resolve(OUT, `${id}.jpg`);
  await writeFile(path, buf);
  console.log(`✓ ${id}.jpg  ${(buf.length / 1024).toFixed(0)}KB`);
  return path;
}

const paths = await Promise.all(SHOTS.map(gen));
// contact sheet (5 across) for quick review
try {
  await execFileP('ffmpeg', ['-nostdin', '-y', ...paths.flatMap(p => ['-i', p]),
    '-filter_complex', `${paths.map((_, i) => `[${i}:v]scale=640:360[v${i}]`).join(';')};${paths.map((_, i) => `[v${i}]`).join('')}hstack=inputs=${paths.length}`,
    resolve(OUT, 'contact-sheet.jpg')]);
  console.log('✓ contact-sheet.jpg');
} catch (e) { console.log('contact sheet skipped:', e.message.slice(0, 80)); }
console.log('\nDONE — keyframes in scripts/films/god-is-good/keyframes/');
