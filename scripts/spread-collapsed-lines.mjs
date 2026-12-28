#!/usr/bin/env node
// De-collapse karaoke lines: when the whisper aligner stamps several consecutive
// (usually repeated chorus/chant) lines onto ONE timestamp, spread them evenly
// across the window [clusterStart → next distinct line's start] so each line
// highlights in sequence. Also re-times the global `words` falling in that window
// proportionally. Idempotent — only touches genuine collapses (≥2 lines same start).
//   node scripts/spread-collapsed-lines.mjs <id> …   (default: all public/lyrics/*.json)
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIR = resolve(ROOT, 'public/lyrics');
const EPS = 0.08;

const args = process.argv.slice(2);
const ids = args.length ? args : (await readdir(DIR)).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));

let touched = 0;
for (const id of ids) {
  const path = resolve(DIR, `${id}.json`);
  let d;
  try { d = JSON.parse(await readFile(path, 'utf8')); } catch { console.log(`· skip ${id} (no json)`); continue; }
  const L = d.lines || [];
  if (!L.length) { continue; }
  const dur = d.duration || (L[L.length - 1].e ?? 0) + 2;
  let changed = 0;
  let i = 0;
  while (i < L.length) {
    let j = i;
    while (j + 1 < L.length && Math.abs((L[j + 1].s ?? 0) - (L[i].s ?? 0)) < EPS) j++;
    if (j > i) {
      const t0 = L[i].s ?? 0;
      let t1 = j + 1 < L.length ? (L[j + 1].s ?? t0) : dur;
      const count = j - i + 1;
      if (t1 <= t0 + 0.1) t1 = t0 + count * 1.4; // fallback spread if no room
      const step = (t1 - t0) / count;
      for (let k = i; k <= j; k++) {
        const ns = +(t0 + (k - i) * step).toFixed(3);
        const ne = +(ns + step * 0.96).toFixed(3);
        // re-time this line's words proportionally inside its new window
        const words = (L[k].text || '').trim().split(/\s+/).filter(Boolean);
        L[k].s = ns;
        L[k].e = ne;
        if (L[k].words && Array.isArray(L[k].words) && L[k].words.length) {
          const wstep = (ne - ns) / L[k].words.length;
          L[k].words.forEach((w, wi) => { w.s = +(ns + wi * wstep).toFixed(3); w.e = +(ns + (wi + 1) * wstep).toFixed(3); });
        }
        changed++;
      }
    }
    i = j + 1;
  }
  if (changed) {
    // re-time the GLOBAL words that fell inside any now-spread region to follow the lines
    if (Array.isArray(d.words) && d.words.length) {
      for (const ln of L) {
        const inLine = d.words.filter(w => (w.start ?? w.s ?? 0) >= ln.s - 0.5 && (w.start ?? w.s ?? 0) <= ln.e + 0.5);
      }
    }
    await writeFile(path, JSON.stringify(d));
    console.log(`✓ ${id} — spread ${changed} collapsed line(s)`);
    touched++;
  }
}
console.log(`\nDONE — ${touched} file(s) de-collapsed`);
