import { execFileSync } from 'node:child_process';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const TOK = process.env.CF_TOK, ACCT = process.env.CF_ACCT;
const _DEF = ['ambrosia','ambrosia-rigel-mix','more-ambrosia','a-little-more','more','leave-a-light-alight','dont-go-stealing-my-heart','dont-go-stealing-antares-mix','lost-my-ticket','voh-rah-mor-ah','aelia-lumara','hold-fast-to-dreams'];
const IDS = process.argv.slice(2).length ? process.argv.slice(2) : _DEF;
await mkdir('data/whisper-cache', { recursive: true });
const tmp = '/tmp/wtest';
for (const id of IDS) {
  const cache = `data/whisper-cache/${id}.json`;
  if (existsSync(cache)) { console.log(`skip (cached) ${id}`); continue; }
  const src = `public/audio/${id}.mp3`;
  if (!existsSync(src)) { console.log(`✗ no mp3 ${id}`); continue; }
  const small = `${tmp}/${id}.mp3`;
  execFileSync('ffmpeg', ['-y','-i',src,'-ar','16000','-ac','1','-b:a','48k',small], { stdio: 'ignore' });
  const dur = Number(execFileSync('ffprobe', ['-v','0','-show_entries','format=duration','-of','csv=p=0',small]).toString().trim()) || 0;
  const b64 = (await readFile(small)).toString('base64');
  let resp, attempt = 0;
  while (attempt++ < 3) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCT}/ai/run/@cf/openai/whisper-large-v3-turbo`, {
      method: 'POST', headers: { Authorization: `Bearer ${TOK}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: b64 }),
    });
    resp = await r.json();
    if (resp.success) break;
    console.log(`  retry ${id} (${attempt}): ${JSON.stringify(resp.errors||'').slice(0,80)}`);
    await new Promise(x => setTimeout(x, 2000));
  }
  if (!resp?.success) { console.log(`✗ FAIL ${id}`); continue; }
  const res = resp.result;
  const words = (res.segments || []).flatMap(s => (s.words || []).map(w => ({ word: w.word, start: w.start, end: w.end })));
  await writeFile(cache, JSON.stringify({ words, segments: res.segments || [], duration: dur, generatedAt: '2026-12-14', source: 'cf-whisper-large-v3-turbo' }));
  console.log(`✓ ${id}  ${words.length} words, ${dur.toFixed(0)}s`);
}
console.log('\nDONE transcribing');
