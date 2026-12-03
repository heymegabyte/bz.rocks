// First-30s MIRROR-DANCE cut for "The Possessed Class" (pivoted direction).
// ONE drop-dead-gorgeous woman dancing artistically in a funhouse that is MAINLY
// mirrors, with stunning rotating/orbiting photography. Ideogram v3 fine-art
// editorial stills (the only live gen rail) + real ffmpeg camera motion (orbit +
// slow rotate + push), fast pose-cuts to imply choreography, kaleidoscopic mirror
// reflections, 2.39 letterbox, scored to the song's first 30s. Tasteful/sensual
// (not explicit — the model's ceiling). Fluid dance needs a funded video rail.
// Run: IDEOGRAM_API_KEY="$(chezmoi decrypt < …/secrets/IDEOGRAM_API_KEY)" \
//        node scripts/films/the-possessed-class/make-mirror-dance.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/Apple/emdash/repositories/bz.rocks';
const ID = 'the-possessed-class';
const DIR = path.join(ROOT, 'scripts', 'films', ID);
const REF = path.join(DIR, 'ref');
const WORK = path.join(ROOT, '.cache', 'veo', ID, 'dance');
const AUDIO = path.join(ROOT, 'public', 'audio', `${ID}.mp3`);
const OUT = path.join(DIR, 'opening-30s.mp4');
const DESK = path.join(process.env.HOME, 'Desktop', `${ID}-opening-30s.mp4`);
for (const d of [REF, WORK]) mkdirSync(d, { recursive: true });

const KEY = (process.env.IDEOGRAM_API_KEY || '').trim();
if (!KEY) { console.error('IDEOGRAM_API_KEY missing'); process.exit(1); }

const CINE = ', fine-art fashion editorial photograph, drop-dead gorgeous, elegant and sensual, tasteful artistic, shot on anamorphic lenses, 2.39 cinematic, dramatic chiaroscuro rim light, deep teal-blue with warm amber accents, fine 35mm grain, hyper-real photoreal skin, no text, no words, no watermark';

// id, seconds, move, prompt. Moves: orbit | spin | pushin | pullback | rise.
const SHOTS = [
  ['d0', 3.5, 'pullback', 'A breathtakingly beautiful woman in a graceful arched dance pose at the center of an infinite funhouse hall of mirrors, her reflection repeating to infinity on every side, sheer sculptural bodysuit, bare shoulders, long elegant lines'],
  ['d1', 2.5, 'spin',     'The elegant silhouette of a beautiful dancer against a single glowing mirror, one arm extended in a graceful line, surrounded by mirrors, backlit, moody'],
  ['d2', 3.0, 'orbit',    'Intimate close framing of a stunning womans face and bare shoulder reflected across many angled funhouse mirrors, soft sensual light, lips parted, eyes closed in motion'],
  ['d3', 2.5, 'spin',     'A beautiful dancer caught mid-spin, hair and sheer fabric sweeping in motion, infinite mirror reflections blurring kaleidoscopically around her, dynamic and elegant'],
  ['d4', 3.5, 'rise',     'Low angle of a gorgeous woman standing powerful and poised in a mirror funhouse, long legs, elegant flowing drape, mirrored walls receding to infinity behind her'],
  ['d5', 3.0, 'orbit',    'A beautiful woman seen from behind, elegant bare back and shoulder blades, glancing over her shoulder, every surrounding mirror reflecting her, sensual and artistic, soft amber rim light'],
  ['d6', 2.5, 'pushin',   'A stunning woman reclining elegantly along a mirrored floor, her perfect reflection beneath her, a hall of mirrors above, moody jewel-tone light, fine-art'],
  ['d7', 3.0, 'spin',     'A gorgeous dancer multiplied in perfect kaleidoscopic symmetry across a dome of mirrors, dozens of identical reflections radiating outward, graceful pose, cinematic'],
  ['d8', 3.0, 'orbit',    'A beautiful woman pressing one hand and her forehead to a cold mirror, her reflection meeting her, bare shoulders, sheer fabric, cold blue light with a warm core, sensual elegant'],
  ['d9', 3.5, 'pullback', 'A breathtaking woman in a triumphant final dance pose at the center of an endless kaleidoscopic funhouse of mirrors, hundreds of reflections spiraling away, dramatic cinematic light, stunning'],
];

async function ideogram(prompt, dest) {
  if (existsSync(dest) && statSync(dest).size > 50000) { console.log(`still ${path.basename(dest)}: cached`); return; }
  const form = new FormData();
  form.set('prompt', prompt);
  form.set('aspect_ratio', '16x9');
  form.set('rendering_speed', 'QUALITY');
  form.set('magic_prompt', 'OFF');
  form.set('style_type', 'REALISTIC');
  const res = await fetch('https://api.ideogram.ai/v1/ideogram-v3/generate', { method: 'POST', headers: { 'Api-Key': KEY }, body: form });
  if (!res.ok) throw new Error(`ideogram ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const url = data?.data?.[0]?.url;
  if (!url) throw new Error(`no image url: ${JSON.stringify(data).slice(0, 200)}`);
  writeFileSync(dest, Buffer.from(await (await fetch(url)).arrayBuffer()));
  console.log(`still ${path.basename(dest)}: generated`);
}

function ff(args) { execFileSync('ffmpeg', ['-nostdin', '-y', ...args], { stdio: ['ignore', 'ignore', 'ignore'] }); }

// All moves end in a center-cropped 1920x800 (2.39) zoompan window; spin adds a gentle
// oscillating frame rotation (rotating photography) on a large canvas so no black corners.
function chain(kind, F) {
  const step = (0.15 / F).toFixed(6);
  const ctr = `x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
  const zp = {
    pushin:   `zoompan=z='min(1.0+${step}*on,1.15)':${ctr}:d=${F}:s=1920x800:fps=30`,
    pullback: `zoompan=z='max(1.15-${step}*on,1.0)':${ctr}:d=${F}:s=1920x800:fps=30`,
    orbit:    `zoompan=z='1.10':x='(iw-iw/zoom)*(0.5+0.42*sin(on/${F}*3.14159))':y='(ih-ih/zoom)*(0.5+0.12*sin(on/${F}*3.14159))':d=${F}:s=1920x800:fps=30`,
    rise:     `zoompan=z='1.08':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(0.85-0.7*(on/${F}))':d=${F}:s=1920x800:fps=30`,
    spin:     `zoompan=z='1.12':x='(iw-iw/zoom)*(0.5+0.30*sin(on/${F}*3.14159))':y='ih/2-(ih/zoom/2)':d=${F}:s=1920x800:fps=30`,
  }[kind];
  // spin: pre-rotate the big canvas a few degrees (oscillating) before the center crop.
  const pre = kind === 'spin'
    ? `scale=4200:-2,rotate='0.07*sin(t*0.9)':c=black,crop=3000:1256`
    : `scale=2880:1206:force_original_aspect_ratio=increase,crop=2880:1206`;
  return `${pre},${zp},noise=alls=6:allf=t,eq=contrast=1.07:saturation=1.08,vignette=PI/5,format=yuv420p`;
}

const list = [];
for (const [id, secs, kind, prompt] of SHOTS) {
  const still = path.join(REF, `dance-${id}.jpg`);
  await ideogram(prompt + CINE, still);
  const F = Math.round(secs * 30);
  const seg = path.join(WORK, `seg-${id}.mp4`);
  ff(['-loop', '1', '-i', still, '-t', String(secs), '-vf', chain(kind, F), '-r', '30', '-c:v', 'libx264', '-crf', '19', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', seg]);
  list.push(seg);
  console.log(`segment ${id}: ${secs}s ${kind}`);
}

const listFile = path.join(WORK, 'list.txt');
writeFileSync(listFile, list.map((f) => `file '${f}'`).join('\n'));
const reel = path.join(WORK, 'reel.mp4');
ff(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', reel]);
ff(['-i', reel, '-i', AUDIO, '-map', '0:v:0', '-map', '1:a:0', '-t', '30', '-c:v', 'libx264', '-crf', '23', '-preset', 'veryfast', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', OUT]);
try { execFileSync('cp', [OUT, DESK]); } catch {}
const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nk=1:nw=1', OUT]).toString().trim();
console.log(`\n✅ ${path.relative(ROOT, OUT)}  (${dur}s, ${(statSync(OUT).size / 1e6).toFixed(1)} MB) + ~/Desktop/${path.basename(DESK)}`);
