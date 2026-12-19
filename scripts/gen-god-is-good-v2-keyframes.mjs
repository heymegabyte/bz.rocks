#!/usr/bin/env node
// "God Is Good" music video V2 — PHOTOREAL top-HBO redo (10 keyframes for the first 60s).
// Grounded, hyper-realistic, thrilling, luxe, gorgeous multicultural cast. NO supernatural VFX
// (no shadows from mouths, no skin→stone). These are the i2v START frames MiniMax Hailuo animates.
// Ideogram v3, 16:9, REALISTIC, photoreal prompt (NO illustration/painting/CGI words).
//   node scripts/gen-god-is-good-v2-keyframes.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const execFileP = promisify(execFile);

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'scripts/films/god-is-good/keyframes-v2');
await mkdir(OUT, { recursive: true });
const KEY = (await execFileP('/Users/Apple/.local/bin/get-secret', ['IDEOGRAM_API_KEY'])).stdout.trim();
if (!KEY) { console.error('no IDEOGRAM_API_KEY'); process.exit(1); }

// Photoreal HBO look — appended to every prompt. Hyper-real, cinematic, NO stylization.
const LOOK = 'Photorealistic cinematic film still, shot on ARRI Alexa 65 with anamorphic lenses, hyper-realistic and indistinguishable from a real photograph, naturalistic skin texture and pores, volumetric cinematic lighting, shallow depth of field, HBO prestige-drama color grade, 8k, award-winning cinematography. No illustration, no painting, no CGI, no 3D render, no cartoon.';
const SHOTS = [
  { id: 's01-cathedral', prompt: `A breathtakingly beautiful dark-skinned Black woman in an elegant emerald silk evening gown stands in a vast gothic cathedral at dawn, golden light pouring through towering stained-glass windows, her face lifted in quiet awe and gratitude. Reverent, luxurious, gorgeous. ${LOOK}` },
  { id: 's02-rooftop', prompt: `A strikingly handsome Latino man in a sharp tailored charcoal three-piece suit stands on the edge of a skyscraper rooftop at golden hour, a glowing metropolis skyline stretching behind him, wind catching his jacket, confident and triumphant. Thrilling, cinematic, luxe. ${LOOK}` },
  { id: 's03-rain-noir', prompt: `A gorgeous Middle-Eastern man in a long black overcoat strides through a neon-lit, rain-soaked city street at night, brilliant reflections on wet asphalt, cinematic haze, intense and determined. Thrilling film-noir energy. ${LOOK}` },
  { id: 's04-choir', prompt: `A joyful, diverse gospel choir in rich crimson robes sing mid-performance in a warm candlelit church, hands raised, radiant faces of many ethnicities, powerful and uplifting. Beautiful, alive, cinematic. ${LOOK}` },
  { id: 's05-gala', prompt: `A stunning East-Asian woman in a flowing liquid-gold gown moves through an opulent candlelit marble-and-gold ballroom, chandeliers glittering, elegant and poised, surrounded by soft bokeh. Luxurious, gorgeous, glamorous. ${LOOK}` },
  { id: 's06-convertible', prompt: `A beautiful mixed-race couple ride in a classic vintage convertible speeding down an open desert highway at sunrise, warm golden light, hair in the wind, exhilarated and free, sweeping landscape. Thrilling, cinematic, joyful. ${LOOK}` },
  { id: 's07-boxer', prompt: `A chiseled, handsome South-Asian boxer wraps his hands in a sunlit old-school gym, dust floating in dramatic beams of light, sweat and focus, grounded grit and quiet resolve. Powerful, cinematic, hard-but-holy. ${LOOK}` },
  { id: 's08-penthouse', prompt: `An elegant, beautiful woman in a flowing floor-length evening gown stands at a floor-to-ceiling penthouse window overlooking a glittering night city, contemplative and dignified, warm interior light. Gorgeous, luxurious, cinematic. ${LOOK}` },
  { id: 's09-mother', prompt: `A radiant Black mother holds her baby in a sun-filled doorway, golden morning light wrapping around them, tender and warm, a quiet moment of profound love. Beautiful, intimate, cinematic. ${LOOK}` },
  { id: 's10-sunrise', prompt: `A diverse group of beautiful people of many ethnicities stand together on a rooftop at sunrise, arms raised toward a breaking golden sky over the city, triumphant and hopeful, sweeping wide shot. Cinematic, uplifting, gorgeous. ${LOOK}` },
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
// two-row contact sheet (5 per row) for review
try {
  const scaled = paths.map((_, i) => `[${i}:v]scale=480:270[v${i}]`).join(';');
  const row1 = paths.slice(0, 5).map((_, i) => `[v${i}]`).join('') + 'hstack=inputs=5[r1]';
  const row2 = paths.slice(5).map((_, i) => `[v${i + 5}]`).join('') + 'hstack=inputs=5[r2]';
  await execFileP('ffmpeg', ['-nostdin', '-y', ...paths.flatMap(p => ['-i', p]),
    '-filter_complex', `${scaled};${row1};${row2};[r1][r2]vstack=inputs=2`, resolve(OUT, 'contact-sheet.jpg')]);
  console.log('✓ contact-sheet.jpg');
} catch (e) { console.log('contact sheet skipped:', e.message.slice(0, 80)); }
console.log('\nDONE — V2 photoreal keyframes in scripts/films/god-is-good/keyframes-v2/');
