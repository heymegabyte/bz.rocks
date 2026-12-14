#!/usr/bin/env node
// One-shot generator: integrate the 14 "A Million Overnight" tracks into the
// catalog. Copies audio, splices Track[] + the Album into src/data.ts, and adds
// cleaned lyrics to src/lyrics-static.ts. Idempotent-ish: refuses to double-insert.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ROOT = join(homedir(), 'emdash/repositories/bz.rocks');
const DL = join(homedir(), 'Downloads/suno-missing');
const dataPath = join(ROOT, 'src/data.ts');
const lyrPath = join(ROOT, 'src/lyrics-static.ts');
const scaffold = JSON.parse(readFileSync(join(ROOT, 'data/missing-songs-scaffold.json'), 'utf8'));
const songs = Array.isArray(scaffold) ? scaffold : scaffold.songs || scaffold.missing || [];
const byPrefix = (p) => songs.find((s) => (s.id || '').startsWith(p));

// Curated album order + metadata. clip = Suno uuid prefix; wisdom = grounded quote.
const ALBUM_ID = 'million-overnight';
const ROW = 36;
const ORDER = [
  { clip: '716253fd', slug: 'wake-up-wake-up', title: 'Wake Up, Wake Up', vibe: 'buoyant pitched-up vocal house', wisdom: '“Wake up, sleeper, rise from the dead, and Christ will shine on you.” — Ephesians 5:14' },
  { clip: '6de8c2e1', slug: 'a-million-overnight', title: 'A Million Overnight', vibe: 'intimate piano cinematic gospel-trap', wisdom: '“Do not despise these small beginnings.” — Zechariah 4:10' },
  { clip: 'e34e3435', slug: 'checkmate', title: 'Checkmate', vibe: 'alternating-voice uptempo rap', wisdom: 'Plan all the way to the end — the end determines the beginning. — The 48 Laws of Power, Law 29' },
  { clip: '878db90b', slug: 'demon-senate', title: 'Demon Senate', vibe: 'cinematic orchestral gospel-trap urgency', wisdom: '“Put on the full armor of God, so you can stand against the devil’s schemes.” — Ephesians 6:11' },
  { clip: 'e7abcd4e', slug: 'calling-calling', title: 'Calling, Calling', vibe: 'wide forest-jungle vocal house', wisdom: '“Many are called, but few are chosen.” — Matthew 22:14' },
  { clip: 'e65f097f', slug: 'point-to-your-star', title: 'Point to Your Star', vibe: 'euphoric piano-soul trap EDM', wisdom: '“We saw his star when it rose and have come to worship him.” — Matthew 2:2' },
  { clip: '9cfd98c5', slug: 'god-is-good', title: 'God Is Good', vibe: 'haunting cathedral dark gospel-trap', wisdom: '“Give thanks to the Lord, for he is good; his love endures forever.” — Psalm 136:1' },
  { clip: '6647abce', slug: 'euphoria-in-hell', title: 'Euphoria in Hell', vibe: 'melodic male-soul, female-vocal gospel-trap', wisdom: '“Though I walk through the valley of the shadow of death, I will fear no evil.” — Psalm 23:4' },
  { clip: 'cc4785fb', slug: 'take-the-fruit', title: 'Take the Fruit', vibe: 'southern-gothic tape-worn soul', wisdom: '“No temptation has overtaken you except what is common… he will also provide a way out.” — 1 Corinthians 10:13' },
  { clip: '54909ff8', slug: 'little-by-little', title: 'Little by Little', vibe: 'analog-saturated sidechain gospel-trap', wisdom: '“Whoever is faithful with little will be faithful with much.” — Luke 16:10' },
  { clip: '764b3ed6', slug: 'the-beginning-happened-later', title: 'The Beginning Happened Later', vibe: 'anthemic cinematic gospel-trap', wisdom: '“So the last will be first, and the first last.” — Matthew 20:16' },
  { clip: 'f9e2625c', slug: 'calm-mind-open-heart', title: 'Calm Mind, Open Heart', vibe: 'chill forest-folk tribal house', wisdom: '“You will keep in perfect peace those whose minds are steadfast.” — Isaiah 26:3' },
  { clip: '118b246c', slug: 'bread-before-a-broadcast', title: 'Bread Before a Broadcast', vibe: 'dark D-minor haunting gospel-trap', wisdom: '“Let your light shine before others, that they may see your good deeds.” — Matthew 5:16' },
  { clip: '1a701723', slug: 'i-am-the-tide', title: 'I Am the Tide', vibe: 'transcendent orchestral gospel-trap', wisdom: '“Deep calls to deep in the roar of your waterfalls.” — Psalm 42:7' }
];

let data = readFileSync(dataPath, 'utf8');
let lyr = readFileSync(lyrPath, 'utf8');

// ── guards ──────────────────────────────────────────────────────────────────
if (data.includes(`id: '${ALBUM_ID}'`)) { console.error('ABORT: album already present in data.ts'); process.exit(1); }
for (const t of ORDER) {
  if (data.includes(`id: '${t.slug}'`)) { console.error(`ABORT: slug collision ${t.slug}`); process.exit(1); }
  if (!byPrefix(t.clip)) { console.error(`ABORT: no scaffold entry for ${t.clip}`); process.exit(1); }
  const src = join(DL, `${byPrefix(t.clip).id}.mp3`);
  if (!existsSync(src)) { console.error(`ABORT: missing audio ${src}`); process.exit(1); }
}

// ── copy audio ────────────────────────────────────────────────────────────
for (const t of ORDER) {
  const src = join(DL, `${byPrefix(t.clip).id}.mp3`);
  const dst = join(ROOT, `public/audio/${t.slug}.mp3`);
  copyFileSync(src, dst);
}
console.log(`copied ${ORDER.length} mp3 → public/audio/`);

// ── build Track[] block ───────────────────────────────────────────────────
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const trackBlocks = ORDER.map((t, i) => `  {
    id: '${t.slug}',
    title: '${esc(t.title)}',
    artist: 'bZ',
    file: '/audio/${t.slug}.mp3',
    cover: COVERS.c4,
    album: '${ALBUM_ID}',
    vibe: '${esc(t.vibe)}',
    zone: { row: ${ROW}, col: ${i} },
    wisdom: '${esc(t.wisdom)}'
  }`).join(',\n');

// splice tracks before the TRACKS-closing "];" (anchored on the final ambrosia track)
const trackAnchor = `  }\n];\n\nexport const TRACK_BY_ID`;
if ((data.split(trackAnchor).length - 1) !== 1) { console.error('ABORT: track anchor not unique'); process.exit(1); }
data = data.replace(trackAnchor, `  },\n${trackBlocks}\n];\n\nexport const TRACK_BY_ID`);

// ── build Album block ─────────────────────────────────────────────────────
const albumBlock = `  },
  {
    id: '${ALBUM_ID}',
    name: 'A Million Overnight',
    cover: COVERS.c4,
    tagline: 'Fourteen anthems for the overnight that took years',
    description: 'The newest drop — the overnight-success gospel, told honest. Wake-up house, strategy rap, and cinematic gospel-trap carry fourteen songs from the first spark (“Wake Up, Wake Up,” “A Million Overnight”) through the long game (“Checkmate,” “Demon Senate”) and the temptations between (“Euphoria in Hell,” “Take the Fruit”) to peace and surrender (“Calm Mind, Open Heart,” “I Am the Tide”). Little by little, the beginning happened later.',
    accent: '#5CFFB0',
    releasedAt: '2026-12-14',
    trackIds: [
${ORDER.map((t) => `      '${t.slug}'`).join(',\n')}
    ]
  }
];`;
const albumAnchor = `      'hold-fast-to-dreams'\n    ]\n  }\n];`;
if ((data.split(albumAnchor).length - 1) !== 1) { console.error('ABORT: album anchor not unique'); process.exit(1); }
data = data.replace(albumAnchor, `      'hold-fast-to-dreams'\n    ]\n${albumBlock}`);

writeFileSync(dataPath, data);
console.log('spliced 14 tracks + album into data.ts');

// ── lyrics ────────────────────────────────────────────────────────────────
const cleanLyrics = (raw, title) => {
  const lines = (raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^\[[^\]]*\]$/.test(l)) // drop [Verse]/[Chorus] section tags
    .filter((l) => !/^\(.*\)$/.test(l) === true || true); // keep ad-libs
  return [title, ...lines];
};
const lyrBlocks = ORDER.map((t) => {
  const s = byPrefix(t.clip);
  const arr = cleanLyrics(s.lyrics, t.title);
  return `  ${JSON.stringify(t.slug)}: ${JSON.stringify(arr)}`;
}).join(',\n');
const lastClose = lyr.lastIndexOf('\n};');
if (lastClose === -1) { console.error('ABORT: lyrics close not found'); process.exit(1); }
lyr = lyr.slice(0, lastClose).replace(/,\s*$/,'') + ',\n' + lyrBlocks + '\n};\n';
writeFileSync(lyrPath, lyr);
console.log(`added ${ORDER.length} lyric entries → lyrics-static.ts`);
console.log('DONE');
