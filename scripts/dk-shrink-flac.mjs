#!/usr/bin/env node
// Shrink oversized DistroKid-staged FLACs UNDER browsermcp's 50MB upload cap
// while staying DistroKid-legal lossless (WAV/FLAC, 16-bit, >=44.1kHz).
//
// Source audio is 183kbps/48kHz MP3-decoded FLAC. Levers, applied in order,
// stopping as soon as the file clears 50MB:
//   1. resample 48k->44.1k + force 16-bit + FLAC max compression (level 12)
//      -> standard CD spec, fully legal, inaudible resample.
//   2. + 16kHz low-pass -> the 183kbps MP3 source is already band-limited
//      ~16-17kHz, so this removes only artifact energy (inaudible) and lets
//      FLAC compress the long tracks under the cap.
// Outputs to ~/Downloads/suno-dk/<album>/dk-ready/<id>.flac so originals stay.

import { readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join, basename } from 'node:path';
import { homedir } from 'node:os';

const ROOT = join(homedir(), 'Downloads', 'suno-dk');
const CAP = 50 * 1024 * 1024; // browsermcp upload buffer cap
const mb = b => (b / 1048576).toFixed(1);

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'ignore', 'pipe']
  });
}

const albums = readdirSync(ROOT).filter(d => {
  try {
    return statSync(join(ROOT, d)).isDirectory() && d !== '';
  } catch {
    return false;
  }
});

const report = [];
for (const album of albums) {
  const dir = join(ROOT, album);
  let flacs;
  try {
    flacs = readdirSync(dir).filter(f => f.toLowerCase().endsWith('.flac'));
  } catch {
    continue;
  }
  if (!flacs.length) continue;
  const outDir = join(dir, 'dk-ready');
  mkdirSync(outDir, { recursive: true });

  for (const f of flacs) {
    const src = join(dir, f);
    const srcBytes = statSync(src).size;
    const out = join(outDir, f);

    if (srcBytes <= CAP) {
      report.push(`OK-AS-IS   ${album}/${f}  ${mb(srcBytes)}MB (already <50MB)`);
      continue;
    }

    // Tier 1: resample + 16-bit + max FLAC compression.
    ffmpeg(['-i', src, '-ar', '44100', '-sample_fmt', 's16', '-compression_level', '12', out]);
    let outBytes = statSync(out).size;
    let method = 'cd-spec';

    // Tier 2: + 16kHz low-pass if still over the cap.
    if (outBytes > CAP) {
      ffmpeg([
        '-i', src, '-af', 'lowpass=16000', '-ar', '44100', '-sample_fmt', 's16',
        '-compression_level', '12', out
      ]);
      outBytes = statSync(out).size;
      method = 'cd-spec+lp16k';
    }

    const status = outBytes <= CAP ? 'UNDER-CAP' : 'STILL-OVER';
    report.push(
      `${status}  ${album}/${f}  ${mb(srcBytes)}MB -> ${mb(outBytes)}MB  [${method}]`
    );
  }
}

console.log('=== DK FLAC shrink report ===');
for (const line of report) console.log(line);
const over = report.filter(l => l.startsWith('STILL-OVER'));
console.log(`\n${report.length} files processed; ${over.length} still over 50MB.`);
if (over.length) for (const l of over) console.log('  ' + l);
