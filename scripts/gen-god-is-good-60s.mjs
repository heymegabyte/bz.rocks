#!/usr/bin/env node
// "God Is Good" music video V2 — FIRST 60s @ 720p. Animates the 10 PHOTOREAL keyframes-v2 via
// MiniMax Hailuo image-to-video on Cloudflare Workers AI — KEYLESS (wrangler OAuth token, ai:write),
// CF-billed. Grounded hyper-real HBO motion, NO supernatural VFX. Overwrites god-is-good.mp4.
// Run keyframes first: node scripts/gen-god-is-good-v2-keyframes.mjs
//   node scripts/gen-god-is-good-60s.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
const execFileP = promisify(execFile);

const ROOT = resolve(import.meta.dirname, '..');
const ACCT = '84fa0d1b16ff8086dd958c468ce7fd59';
const MODEL = 'minimax/hailuo-2.3';
const RUN = `https://api.cloudflare.com/client/v4/accounts/${ACCT}/ai/run`;
const KF = resolve(ROOT, 'scripts/films/god-is-good/keyframes-v2');
const CACHE = resolve(ROOT, '.cache/god-is-good-v2');
const OUT = resolve(ROOT, 'public/media/pub/god-is-good.mp4');
await mkdir(CACHE, { recursive: true });
const log = (...a) => console.log(`[gig60 ${new Date().toISOString().slice(11, 19)}]`, ...a);

// grounded cinematic HBO motion from each photoreal still. No supernatural.
const SHOTS = [
  { kf: 's01-cathedral', motion: 'slow cinematic push-in toward her as she lifts her gaze into the pouring dawn light, dust motes drifting, her emerald gown shifting gently' },
  { kf: 's02-rooftop', motion: 'a sweeping cinematic orbit around him on the rooftop edge, his suit jacket billowing in the wind, the glowing city skyline turning behind him' },
  { kf: 's03-rain-noir', motion: 'he strides forward through the neon rain, bright reflections rippling on the wet street, a slow dramatic tracking shot, cinematic haze' },
  { kf: 's04-choir', motion: 'the gospel choir sways and sings with building energy, hands rising, warm candlelight flickering, a slow push-in across their joyful faces' },
  { kf: 's05-gala', motion: 'she glides gracefully across the marble ballroom, her liquid-gold gown flowing behind her, chandeliers glittering, an elegant slow dolly' },
  { kf: 's06-convertible', motion: 'the vintage convertible races down the open desert highway at sunrise, their hair streaming in the wind, a fast exhilarating tracking shot alongside' },
  { kf: 's07-boxer', motion: 'he finishes wrapping his hands and raises his fists with focused resolve, dust drifting through the sunbeams, a slow powerful push-in' },
  { kf: 's08-penthouse', motion: 'a slow cinematic dolly toward her at the window as she gazes over the glittering night city, soft reflections, contemplative and still' },
  { kf: 's09-mother', motion: 'she gently sways holding her baby in the golden doorway light, a tender slow push-in, warm and intimate' },
  { kf: 's10-sunrise', motion: 'the diverse group raise their arms higher toward the breaking golden sunrise, a soaring slow crane-up and pull-back over the rooftop, triumphant' },
];

function token() { return readFile(`${process.env.HOME}/.wrangler/config/default.toml`, 'utf8').then(t => t.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1]); }
async function refreshToken() { try { await execFileP('npx', ['wrangler', 'whoami'], { cwd: ROOT, timeout: 60000 }); } catch {} return token(); }

async function genClip(shot, idx) {
  const dest = resolve(CACHE, `${shot.kf}.mp4`);
  try { await access(dest); log(`cached ${shot.kf}`); return dest; } catch {}
  const firstFrame = `data:image/jpeg;base64,${(await readFile(resolve(KF, `${shot.kf}.jpg`))).toString('base64')}`;
  let tok = await token();
  for (let attempt = 1; attempt <= 4; attempt++) {
    log(`shot ${idx + 1}/10 ${shot.kf} — attempt ${attempt}…`);
    const input = { prompt: shot.motion, first_frame_image: firstFrame, duration: 6, resolution: '768P' };
    const res = await fetch(RUN, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, input }) });
    const j = await res.json().catch(() => ({}));
    const url = j?.result?.result?.video || j?.result?.result?.video_url || j?.result?.video;
    if (url) { await writeFile(dest, Buffer.from(await (await fetch(url)).arrayBuffer())); log(`✓ ${shot.kf}.mp4`); return dest; }
    const err = JSON.stringify(j?.errors || j).slice(0, 180);
    log(`… ${shot.kf} no url (HTTP ${res.status}): ${err}`);
    if (res.status === 401) { tok = await refreshToken(); continue; }
    if (attempt === 4) throw new Error(`${shot.kf}: ${err}`);
    await new Promise(r => setTimeout(r, 5000));
  }
}

log(`rail = CF Workers AI ${MODEL} (keyless, i2v, 10 shots → 60s @ 720p)`);
const clips = new Array(SHOTS.length);
const queue = SHOTS.map((s, i) => [s, i]);
async function worker() { while (queue.length) { const [s, i] = queue.shift(); clips[i] = await genClip(s, i); } }
await Promise.all([worker(), worker(), worker()]);

// stitch → normalize to 720p → lay first-60s of the song
const listFile = resolve(CACHE, 'list.txt');
await writeFile(listFile, clips.map(c => `file '${c}'`).join('\n'));
const silent = resolve(CACHE, 'reel.mp4');
await execFileP('ffmpeg', ['-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-r', '30', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2', silent]);
await execFileP('ffmpeg', ['-nostdin', '-y', '-i', silent, '-i', resolve(ROOT, 'public/audio/god-is-good.mp3'), '-t', '60', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', OUT]);
const sz = (await readFile(OUT)).length;
log(`DONE → public/media/pub/god-is-good.mp4 (${(sz / 1e6).toFixed(1)}MB)`);
if (sz > 25 * 1024 * 1024) log(`⚠ ${(sz / 1e6).toFixed(1)}MB > 25 MiB Workers-Assets cap — re-encode smaller (raise CRF) before deploy`);
