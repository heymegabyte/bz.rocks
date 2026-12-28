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
const KF = resolve(ROOT, 'scripts/films/god-is-good/keyframes-v3');
const CACHE = resolve(ROOT, '.cache/god-is-good-v3');
const OUT = resolve(ROOT, 'public/media/pub/god-is-good.mp4');
await mkdir(CACHE, { recursive: true });
const log = (...a) => console.log(`[gig60 ${new Date().toISOString().slice(11, 19)}]`, ...a);

// V3 gnome-sin concept. Hyper-real HBO motion; the GNOMES stay perfectly still (they are ceramic),
// the humans move — reinforcing the sin→gnome reveal. Sensual = tasteful, no explicit.
const SHOTS = [
  { kf: 's01-garden', motion: 'a slow cinematic push-in across the moonlit garden of ceramic gnomes toward the glowing mansion, fog drifting, candlelight flickering in the windows, the gnomes perfectly still' },
  { kf: 's02-affair', motion: 'the couple draw slowly closer in a charged, sensual candlelit embrace, intimate and sultry, her hand sliding to the back of his neck, the ceramic gnome on the mantel unmoving' },
  { kf: 's03-liar', motion: 'he laughs and raises his champagne with a charming, deceitful smile, the glittering gala shifting around him, a slow cinematic push-in, the little gnome on the table still' },
  { kf: 's04-bed-gnome', motion: 'a slow quiet dolly across the rumpled silk sheets toward the ceramic gnome resting on the pillow as the man sleeps, soft morning light, eerie stillness, the gnome perfectly motionless' },
  { kf: 's05-cruel', motion: 'she hurls the glass of red wine with a cold imperious sneer, the wine splashing across the marble, seductive and cruel, the row of ceramic gnomes watching, unmoving' },
  { kf: 's06-murder', motion: 'smoke curls slowly from the lowered pistol as he stares down coldly, lamplight trembling, a slow tense push-in, strictly implied, nothing graphic shown, the gnome on the desk still' },
  { kf: 's07-chair-gnome', motion: 'a slow cinematic reveal pushing in on the ceramic gnome seated in the velvet armchair wearing the red boutonnière, champagne fizzing beside it, elegant guests drifting past unaware, the gnome motionless' },
  { kf: 's08-decadence', motion: 'the languid group shift and recline in the hazy golden light, sensual and slow, smoke drifting, and the two ceramic gnome figures seated among them stay perfectly still, a slow dolly' },
  { kf: 's09-realize', motion: 'she turns in dawning fear, candlelight trembling, ceramic gnomes multiplying in the mirrors around her, her pale porcelain fingertips held up, a tense slow push-in' },
  { kf: 's10-dawn', motion: 'a soaring slow crane-up and pull-back over the dawn garden now full of ceramic gnomes where the people once stood, golden mist rising, haunting and beautiful' },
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
