#!/usr/bin/env node
// "God Is Good" music video V3 — THE GNOME CONCEPT, done right. Hyper-real, HBO-prestige,
// sultry/sensual, addictive sin-drama: beautiful multicultural people (young + old) SIN and
// become garden gnomes — shown LOW-PROFILE + artistically (gnome appears where they were, a
// subtle ceramic fingertip), NEVER a cheesy golem/shadow morph. 10 keyframes for the first 60s.
// Ideogram v3, 16:9, REALISTIC, photoreal. Sensual = tasteful HBO-prestige (clothed), no explicit.
//   node scripts/gen-god-is-good-v3-keyframes.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const execFileP = promisify(execFile);

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'scripts/films/god-is-good/keyframes-v3');
await mkdir(OUT, { recursive: true });
const KEY = (await execFileP('/Users/Apple/.local/bin/get-secret', ['IDEOGRAM_API_KEY'])).stdout.trim();
if (!KEY) { console.error('no IDEOGRAM_API_KEY'); process.exit(1); }

const LOOK = 'Photorealistic cinematic film still, shot on ARRI Alexa 65 anamorphic lenses, hyper-realistic and indistinguishable from real footage, naturalistic skin texture and pores, moody HBO prestige-drama lighting, rich sultry low-key chiaroscuro, candlelight and gold, shallow depth of field, subtle film grain, 2.39 cinematic color grade. No illustration, no painting, no CGI, no cartoon, no 3D render.';
const SHOTS = [
  { id: 's01-garden', prompt: `A vast moonlit luxury estate garden at dusk, crowded with weathered ceramic garden gnomes half-hidden among white roses, marble statues and drifting fog, glowing mansion windows behind. Beautiful, opulent and quietly ominous, no people. ${LOOK}` },
  { id: 's02-affair', prompt: `A stunning multicultural couple in a charged, sensual embrace against a candlelit wall of an opulent bedroom, intimate and sultry and seductive, a gold wedding band glinting on his hand, elegant and tasteful HBO prestige sensuality. A single ceramic garden gnome sits watching on the mantelpiece. ${LOOK}` },
  { id: 's03-liar', prompt: `A distinguished handsome silver-haired older man in a sharp black tuxedo charms and smoothly lies to a glittering crowd at a lavish candlelit gala, a confident deceitful smile, champagne in hand. A small ceramic garden gnome sits among the table decorations beside him. ${LOOK}` },
  { id: 's04-bed-gnome', prompt: `Soft morning light in the opulent bedroom, rumpled silk sheets, a handsome man asleep alone — and on the pillow beside him, exactly where a woman lay, now sits a small ceramic garden gnome, subtle and uncanny. Quiet, eerie, cinematic, photoreal, absolutely no CGI effect. ${LOOK}` },
  { id: 's05-cruel', prompt: `A gorgeous, icy young woman in a sleek backless red evening gown sneers with cruel contempt and hurls a glass of red wine across an opulent marble hall, imperious and seductive and cold. Several ceramic garden gnomes watch from a shelf behind her. ${LOOK}` },
  { id: 's06-murder', prompt: `A sharp beautiful man in a tailored charcoal suit stands coldly over a shadowed slumped figure in an opulent wood-panelled study, a pistol lowered at his side, cigarette smoke curling in the lamplight, strictly implied menace, absolutely no blood and no gore. A ceramic garden gnome on the desk faces him. ${LOOK}` },
  { id: 's07-chair-gnome', prompt: `The lavish gala later and emptier: in the distinguished man's velvet armchair now sits a ceramic garden gnome wearing his red boutonnière, his champagne flute still fizzing on the side table, elegant guests blurred in the background not noticing. Uncanny, photoreal, no CGI. ${LOOK}` },
  { id: 's08-decadence', prompt: `A sultry diverse group of beautiful people, young and old and multicultural, draped languidly over velvet couches in a hazy opulent golden lounge, sensual tasteful decadence and drifting smoke — and seated perfectly still among them, blending in, two of the figures are actually ceramic garden gnomes. Addictive, eerie, HBO prestige. ${LOOK}` },
  { id: 's09-realize', prompt: `A breathtaking woman alone in a vast candlelit mirrored ballroom turns with dawning fear as she notices ceramic garden gnomes multiplying in her reflections around her, and the very fingertips of one hand have only just begun to turn to pale porcelain — extremely subtle, only the fingertips. Tense, gorgeous, cinematic, photoreal. ${LOOK}` },
  { id: 's10-dawn', prompt: `The luxury estate garden at misty dawn, now filled with many ceramic garden gnomes standing where people once were, one gnome still wearing a diamond necklace, another a tuxedo lapel, soft golden sunrise light, melancholy and poetic and haunting. Beautiful, cinematic, photoreal. ${LOOK}` },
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
  if (!url) throw new Error(`${id}: no url — ${JSON.stringify(j).slice(0, 220)}`);
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  await writeFile(resolve(OUT, `${id}.jpg`), buf);
  console.log(`✓ ${id}.jpg  ${(buf.length / 1024).toFixed(0)}KB`);
  return resolve(OUT, `${id}.jpg`);
}

const paths = [];
for (const s of SHOTS) { try { paths.push(await gen(s)); } catch (e) { console.log(`✗ ${s.id}: ${e.message.slice(0, 120)}`); } }
// two-row contact sheet
try {
  const scaled = paths.map((_, i) => `[${i}:v]scale=480:270[v${i}]`).join(';');
  const n = paths.length, half = Math.ceil(n / 2);
  const row1 = paths.slice(0, half).map((_, i) => `[v${i}]`).join('') + `hstack=inputs=${half}[r1]`;
  const row2 = paths.slice(half).map((_, i) => `[v${i + half}]`).join('') + `hstack=inputs=${n - half}[r2]`;
  await execFileP('ffmpeg', ['-nostdin', '-y', ...paths.flatMap(p => ['-i', p]), '-filter_complex', `${scaled};${row1};${row2};[r1][r2]vstack=inputs=2`, resolve(OUT, 'contact-sheet.jpg')]);
  console.log('✓ contact-sheet.jpg');
} catch (e) { console.log('contact sheet skipped:', e.message.slice(0, 80)); }
console.log(`\nDONE — ${paths.length}/10 V3 gnome-concept keyframes in scripts/films/god-is-good/keyframes-v3/`);
