#!/usr/bin/env node
// "God Is Good" music video — FIRST 30s. Animates the 5 Ideogram keyframes via
// MiniMax Hailuo image-to-video on Cloudflare Workers AI — KEYLESS (wrangler OAuth
// token, ai:write), CF-billed. NO Fal key, NO MiniMax balance. Field = first_frame_image.
// Run keyframes first: node scripts/gen-god-is-good-keyframes.mjs
//   node scripts/gen-god-is-good-30s.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, access, readFile as rf } from 'node:fs/promises';
import { resolve } from 'node:path';
const execFileP = promisify(execFile);

const ROOT = resolve(import.meta.dirname, '..');
const ACCT = '84fa0d1b16ff8086dd958c468ce7fd59';
const MODEL = 'minimax/hailuo-2.3';
const RUN = `https://api.cloudflare.com/client/v4/accounts/${ACCT}/ai/run`;
const KF = resolve(ROOT, 'scripts/films/god-is-good/keyframes');
const CACHE = resolve(ROOT, '.cache/god-is-good');
const OUT = resolve(ROOT, 'public/media/pub/god-is-good.mp4');
await mkdir(CACHE, { recursive: true });
await mkdir(resolve(ROOT, 'public/media/pub'), { recursive: true });
const log = (...a) => console.log(`[gig ${new Date().toISOString().slice(11, 19)}]`, ...a);

// motion prompts (movement FROM each keyframe). Violence stays implied / off-screen (cap-safe).
const SHOTS = [
  { kf: 'shot1-garden', motion: 'slow cinematic push-in through the misty garden toward the glowing cottage window, fog drifting gently, the ceramic gnomes perfectly still, a subtle candle flicker in the window' },
  { kf: 'shot2-couple', motion: 'the beautiful couple slowly turn to face each other in charged silence, a gentle dolly-in, her emerald gown shifting in the night breeze, the little garden gnome unmoving in the flowerbed' },
  { kf: 'shot3-sin', motion: 'a tense charged standoff in the fog, the elegant figure steps back warily as a long shadow falls across the moonlit garden, mist swirling, the ceramic gnome watching — ominous and dreadful, nothing violent shown' },
  { kf: 'shot4-freeze', motion: 'pale grey stone and delicate silver frost slowly crawl up her beautiful face and neck, fine cracks and crystalline ice spreading, her expression freezing in place as she turns into a smooth porcelain garden gnome' },
  { kf: 'shot5-newgnome', motion: 'a slow gentle pull-back at misty dawn revealing the new pale stone gnome standing among the older weathered gnomes, soft golden sunrise light rising, fog thinning' },
];

function token() { return readFile(`${process.env.HOME}/.wrangler/config/default.toml`, 'utf8').then(t => t.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1]); }
async function refreshToken() { try { await execFileP('npx', ['wrangler', 'whoami'], { cwd: ROOT, timeout: 60000 }); } catch {} return token(); }

async function genClip(shot, idx) {
  const dest = resolve(CACHE, `${shot.kf}.mp4`);
  try { await access(dest); log(`cached ${shot.kf}`); return dest; } catch {}
  const firstFrame = `data:image/jpeg;base64,${(await rf(resolve(KF, `${shot.kf}.jpg`))).toString('base64')}`;
  let tok = await token();
  for (let attempt = 1; attempt <= 3; attempt++) {
    log(`shot ${idx + 1}/5 ${shot.kf} — attempt ${attempt}…`);
    const input = { prompt: shot.motion, first_frame_image: firstFrame, duration: 6, resolution: '768P' };
    const res = await fetch(RUN, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, input }) });
    const j = await res.json().catch(() => ({}));
    const url = j?.result?.result?.video || j?.result?.result?.video_url || j?.result?.video;
    if (url) {
      await writeFile(dest, Buffer.from(await (await fetch(url)).arrayBuffer()));
      log(`✓ ${shot.kf}.mp4`);
      return dest;
    }
    const err = JSON.stringify(j?.errors || j).slice(0, 180);
    log(`… ${shot.kf} no url (HTTP ${res.status}): ${err}`);
    if (res.status === 401) { tok = await refreshToken(); continue; }   // stale access token → refresh
    if (attempt === 3) throw new Error(`${shot.kf}: ${err}`);
    await new Promise(r => setTimeout(r, 4000));
  }
}

// generate (concurrency 2 — independent i2v calls; keeps token-refresh races minimal)
log(`rail = CF Workers AI ${MODEL} (keyless, i2v via first_frame_image)`);
const clips = new Array(SHOTS.length);
const queue = SHOTS.map((s, i) => [s, i]);
async function worker() { while (queue.length) { const [s, i] = queue.shift(); clips[i] = await genClip(s, i); } }
await Promise.all([worker(), worker()]);

// stitch + normalize + lay first-30s of the song
const listFile = resolve(CACHE, 'list.txt');
await writeFile(listFile, clips.map(c => `file '${c}'`).join('\n'));
const silent = resolve(CACHE, 'reel.mp4');
await execFileP('ffmpeg', ['-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2', silent]);
await execFileP('ffmpeg', ['-nostdin', '-y', '-i', silent, '-i', resolve(ROOT, 'public/audio/god-is-good.mp3'), '-t', '30', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', OUT]);
const sz = (await rf(OUT)).length;
log(`DONE → public/media/pub/god-is-good.mp4 (${(sz / 1e6).toFixed(1)}MB)`);
if (sz > 25 * 1024 * 1024) log(`⚠ ${(sz / 1e6).toFixed(1)}MB exceeds the 25 MiB Workers-Assets cap — re-encode smaller before deploy`);
