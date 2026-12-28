#!/usr/bin/env node
// Generate the "A Million Overnight" album cover via Ideogram v3 (estate image rail;
// OpenAI image gen is dead — see memory reference-asset-and-email-rails). 1024² JPEG → public/art/.
//   node scripts/gen-million-cover.mjs
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const KEY =
  process.env.IDEOGRAM_API_KEY ||
  (() => {
    try {
      return execFileSync('/Users/Apple/.local/bin/get-secret', ['IDEOGRAM_API_KEY'], { encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  })();
if (!KEY) { console.error('IDEOGRAM_API_KEY missing'); process.exit(1); }

const OUT = path.join(process.cwd(), 'public', 'art');
const file = 'cover-million-overnight.jpg';
const prompt =
  'Album cover art, perfect square 1:1 composition, cinematic HBO-grade color, volumetric light, ' +
  '35mm film grain, premium gallery print, hyper-detailed, anti-AI-slop, no watermark. ' +
  'A lone figure sits at a grand piano in a dark empty room in the blue hour before dawn, lit by a single ' +
  'warm desk lamp; above and behind, the ceiling dissolves into a vast cosmos of a million tiny cyan stars, ' +
  'and a luminous staircase of light climbs from the piano up into the star-field — the overnight success ' +
  'that secretly took years of quiet work. Faint constellations form the shape of hands reaching down to help. ' +
  'Reverent, aspirational, hustle-gospel, cinematic noir-cosmic. Elegant neon-cyan title text ' +
  '"A MILLION OVERNIGHT" across the top, small "bZ" beneath. Mint-green #5CFFB0 and electric-cyan #00E5FF ' +
  'highlights, violet #7C3AED shadows. Palette: deep midnight #060610, electric cyan #00E5FF, violet #7C3AED, mint #5CFFB0.';

const t0 = Date.now();
if (existsSync(path.join(OUT, file))) { console.log(`${file} exists — overwriting`); }
const form = new FormData();
form.set('prompt', prompt);
form.set('aspect_ratio', '1x1');
form.set('rendering_speed', 'QUALITY');
form.set('num_images', '1');
form.set('magic_prompt', 'OFF');
form.set('style_type', 'REALISTIC');
const res = await fetch('https://api.ideogram.ai/v1/ideogram-v3/generate', {
  method: 'POST',
  headers: { 'Api-Key': KEY },
  body: form
});
if (!res.ok) { console.error(`${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
const data = await res.json();
const url = data?.data?.[0]?.url;
if (!url) { console.error(`no url: ${JSON.stringify(data).slice(0, 200)}`); process.exit(1); }
const img = Buffer.from(await (await fetch(url)).arrayBuffer());
const jpg = await sharp(img).resize(1024, 1024, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90 }).toBuffer();
await writeFile(path.join(OUT, file), jpg);
console.log(`${file} ok ${(jpg.length / 1024) | 0}KB in ${Date.now() - t0}ms`);
