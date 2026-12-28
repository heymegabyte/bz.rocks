// Reads JSON {slug:signedUrl} on stdin, downloads each WAV to ~/Downloads/suno-dk/<album>/<slug>.wav
import { writeFile, mkdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
const ALBUMS = {
  'wake-up-alice': ['wake-up-alice','the-rabbit-is-only-a-rabbit','the-possessed-class','control-room-in-your-mind','the-alien-me-show','the-7-11-prophecy','above-the-grays','last-call-at-the-hub','find-me-on-algenib','dont-let-the-future-call-us'],
  'the-pause': ['facts-before-fear','clear-mind-kind-heart','peace-is-a-practice','one-breath-one-step','one-at-a-time','one-small-move','pause','right-here-right-now','no-vacancy','count-me-out-count-again','happy-anyway','one-wish-left','the-last-word','the-way-you-saw-the-world'],
  'little-lanterns': ['god-pointed-at-the-poor','ambrosia-leavened-bread','meet-me-by-the-mercy-tree','mercy-tree-gray-mix','this-little-light-of-mine','stars-dont-need-permission','a-hundred-books-one-life','a-hundred-books-longform','a-little-for-me','little-lanterns','paper-planes-to-paradise','sidewalk-picasso','watch-the-stars-come-out','fourteen-fins'],
};
const albumOf = (slug) => Object.entries(ALBUMS).find(([a,ss]) => ss.includes(slug))?.[0];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
const base = `${homedir()}/Downloads/suno-dk`;
let raw=''; for await (const c of process.stdin) raw+=c;
const map = JSON.parse(raw);
const slugs = Object.keys(map);
let ok=0, skip=0, fail=0;
await Promise.all(slugs.map(async (slug) => {
  const album = albumOf(slug);
  if (!album) { console.log(`? no album for ${slug}`); fail++; return; }
  const dir = `${base}/${album}`;
  const path = `${dir}/${slug}.wav`;
  try { const st = await stat(path); if (st.size > 1_000_000) { skip++; return; } } catch {}
  try {
    await mkdir(dir, { recursive: true });
    const r = await fetch(map[slug], { headers: { 'User-Agent': UA } });
    if (!r.ok) { console.log(`✗ ${slug} http ${r.status}`); fail++; return; }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 500_000) { console.log(`✗ ${slug} too small (${buf.length})`); fail++; return; }
    await writeFile(path, buf);
    console.log(`✓ ${album}/${slug}.wav  ${(buf.length/1048576).toFixed(1)}M`);
    ok++;
  } catch (e) { console.log(`✗ ${slug} ${e.message}`); fail++; }
}));
console.log(`\nDOWNLOADED ${ok} · SKIPPED ${skip} · FAILED ${fail}`);
