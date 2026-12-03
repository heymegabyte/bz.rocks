// First-30s CINEMATIC ANIMATIC for "The Possessed Class".
// The paid video rails (Seedance/Fal + MiniMax) are unfunded, so the opening is
// built as a motion-still previs: Ideogram v3 keyframes (one per shot) driven by
// real ffmpeg camera moves (zoompan), hard-cut to the vocal phrasing, 2.39 letterbox,
// film grain, scored to the song's first 30s. The manifest renders to full AI video
// the instant a generation rail is funded. Re-runnable: cached stills are reused.
//
// Run: IDEOGRAM_API_KEY="$(chezmoi decrypt < …/secrets/IDEOGRAM_API_KEY)" \
//        node scripts/films/the-possessed-class/make-animatic.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/Apple/emdash/repositories/bz.rocks';
const ID = 'the-possessed-class';
const DIR = path.join(ROOT, 'scripts', 'films', ID);
const REF = path.join(DIR, 'ref');
const WORK = path.join(ROOT, '.cache', 'veo', ID, 'animatic');
const AUDIO = path.join(ROOT, 'public', 'audio', `${ID}.mp3`);
const OUT = path.join(DIR, 'opening-30s.mp4');
const DESK = path.join(process.env.HOME, 'Desktop', `${ID}-opening-30s.mp4`);
for (const d of [REF, WORK]) mkdirSync(d, { recursive: true });

const KEY = (process.env.IDEOGRAM_API_KEY || '').trim();
if (!KEY) { console.error('IDEOGRAM_API_KEY missing'); process.exit(1); }

const CINE = ', hyper-real cinematic film still, shot on anamorphic lenses, 2.39 aspect, fine 35mm grain, dramatic volumetric light, HBO-grade color, photoreal, no text, no words, no captions, no watermark';

// shot id → [segment seconds (phrase-timed), camera move, extra prompt]
const SHOTS = [
  ['p0', 5.0, 'pushin',  'A vast empty carnival hall of mirrors receding to infinity in cold looking-glass blue, one tall mirror spiderwebbed with a single crack, dust in a low shaft of light, carnival bulbs bokeh in the dark, no people'],
  ['p1', 4.0, 'track',   'A striking grounded woman in a sharp scarlet dress inside a funhouse hall of mirrors, her figure fractured across a dozen angled glass panels, one gloved hand pressed to a cracked mirror, cold blue light with scarlet rim, photoreal skin'],
  ['p2', 2.5, 'pullback','One womans reflection in a scarlet dress multiplied into a silent crowd of identical figures receding down an endless mirrored corridor, cold cathedral-blue carnival light, faint scarlet cores, hazy depth'],
  ['p3', 3.5, 'pushin',  'The backlit silhouette of a man stepping through a funhouse doorway into a cold blue hall of mirrors, a worn notebook in one hand, face in shadow, carnival bulbs bokeh behind him, volumetric haze'],
  ['p4', 7.8, 'pushin',  'A mirror in a cold blue hall of mirrors becomes a window into a cramped basement at night, glowing red utility-bill numbers on the wall beside an unmade bed, the mirrored hall and the red memory bleeding together, melancholic'],
  ['p5', 7.2, 'orbit',   'A funhouse hall of mirrors: one warped mirror shows a man wearing a golden crown on a throne, one clean mirror beside it shows him plain and tired, a striking woman in a scarlet dress stands beside the clean mirror watching him, cold blue with corrupting gold and scarlet'],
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
  if (!res.ok) throw new Error(`ideogram ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const data = await res.json();
  const url = data?.data?.[0]?.url;
  if (!url) throw new Error(`no image url: ${JSON.stringify(data).slice(0, 180)}`);
  writeFileSync(dest, Buffer.from(await (await fetch(url)).arrayBuffer()));
  console.log(`still ${path.basename(dest)}: generated`);
}

function ff(args) { execFileSync('ffmpeg', ['-nostdin', '-y', ...args], { stdio: ['ignore', 'ignore', 'inherit'] }); }

function move(kind, F) {
  const step = (0.16 / F).toFixed(6);
  const ctr = `x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
  if (kind === 'pullback') return `zoompan=z='max(1.16-${step}*on,1.0)':${ctr}:d=${F}:s=1920x800:fps=30`;
  if (kind === 'track')    return `zoompan=z='1.07':x='(iw-iw/zoom)*(on/${F})':y='ih/2-(ih/zoom/2)':d=${F}:s=1920x800:fps=30`;
  if (kind === 'orbit')    return `zoompan=z='1.09':x='(iw-iw/zoom)*(0.5+0.45*sin(on/${F}*3.14159))':y='(ih-ih/zoom)*(0.5+0.10*sin(on/${F}*3.14159))':d=${F}:s=1920x800:fps=30`;
  return `zoompan=z='min(1.0+${step}*on,1.16)':${ctr}:d=${F}:s=1920x800:fps=30`; // pushin
}

const list = [];
for (const [id, secs, kind, prompt] of SHOTS) {
  const still = path.join(REF, `still-${id}.jpg`);
  await ideogram(prompt + CINE, still);
  const F = Math.round(secs * 30);
  const seg = path.join(WORK, `seg-${id}.mp4`);
  const vf = `scale=2880:1206:force_original_aspect_ratio=increase,crop=2880:1206,${move(kind, F)},noise=alls=7:allf=t,eq=contrast=1.06:saturation=1.05,format=yuv420p`;
  ff(['-loop', '1', '-i', still, '-t', String(secs), '-vf', vf, '-r', '30', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', seg]);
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
