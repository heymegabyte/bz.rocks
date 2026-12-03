// CF-NATIVE video generation via Cloudflare Workers AI (bytedance/seedance-2.5),
// keyless — uses the wrangler OAuth token (ai:write scope). NO Fal/MiniMax key, CF-billed.
// This is the service AI Gateway fronts; set CF_AI_GATEWAY=<gateway-id> to route through a
// named gateway for observability once one exists (needs an ai-gateway:write token to create).
// Reads the dance manifest shots → one seedance clip per shot → .cache/.../clips/<id>.mp4.
// Run: node scripts/films/the-possessed-class/gen-cf.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/Apple/emdash/repositories/bz.rocks';
const ID = 'the-possessed-class';
const ACCT = '84fa0d1b16ff8086dd958c468ce7fd59';
const MODEL = process.env.CF_VIDEO_MODEL || 'bytedance/seedance-2.5';
const GATEWAY = process.env.CF_AI_GATEWAY || '';
const DURATION = parseInt(process.env.CF_DURATION || '5', 10);
const CLIPS = path.join(ROOT, '.cache', 'veo', ID, 'clips');
mkdirSync(CLIPS, { recursive: true });

const TOK = readFileSync(`${process.env.HOME}/.wrangler/config/default.toml`, 'utf8').match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
if (!TOK) { console.error('no wrangler oauth token'); process.exit(1); }

const manifest = JSON.parse(readFileSync(path.join(ROOT, 'scripts/films', ID, 'manifest.json'), 'utf8'));
const shots = process.env.SHOTS ? process.env.SHOTS.split(',').map((s) => manifest.shots.find((x) => x.id === s.trim())).filter(Boolean) : manifest.shots;

const base = GATEWAY
  ? `https://gateway.ai.cloudflare.com/v1/${ACCT}/${GATEWAY}/workers-ai/${MODEL}`
  : `https://api.cloudflare.com/client/v4/accounts/${ACCT}/ai/run`;

async function genClip(shot) {
  const dest = path.join(CLIPS, `${shot.id}.mp4`);
  if (existsSync(dest) && statSync(dest).size > 100000) { console.log(`${shot.id}: cached`); return; }
  const input = { prompt: shot.veoPrompt, aspect_ratio: '16:9', duration: DURATION, resolution: '720p' };
  const body = GATEWAY ? JSON.stringify(input) : JSON.stringify({ model: MODEL, input });
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(base, { method: 'POST', headers: { Authorization: `Bearer ${TOK}`, 'Content-Type': 'application/json' }, body });
      const j = await res.json();
      const url = j?.result?.result?.video || j?.result?.result?.video_url || j?.result?.video || j?.result?.task?.content?.url || j?.result?.task?.content?.video_url;
      if (!url) throw new Error(`no video url — ${JSON.stringify(j?.errors || j).slice(0, 220)}`);
      const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
      writeFileSync(dest, buf);
      console.log(`${shot.id}: done (${(buf.length / 1e6).toFixed(1)}MB)`);
      return;
    } catch (e) {
      console.error(`${shot.id}: attempt ${attempt} — ${e.message}`);
      if (attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

const queue = [...shots];
async function worker() { while (queue.length) { const s = queue.shift(); try { await genClip(s); } catch (e) { console.error(`FAILED ${s.id}: ${e.message}`); } } }
await Promise.all([worker(), worker(), worker()]);
console.log(`\nclips in ${path.relative(ROOT, CLIPS)}:`);
for (const s of shots) { const f = path.join(CLIPS, `${s.id}.mp4`); console.log(` ${s.id}: ${existsSync(f) ? (statSync(f).size / 1e6).toFixed(1) + 'MB' : 'MISSING'}`); }
