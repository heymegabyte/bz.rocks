#!/usr/bin/env node
// Generate shareable "two new albums" promo creative from the REAL album covers
// (reliable text via SVG overlay — no diffusion-model text garbling). Black+cyan
// brand. Outputs X/landscape, IG square, and story formats to public/promo/.
//   node scripts/gen-promo-creative.mjs
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'public/promo');
await mkdir(OUT, { recursive: true });

const COVERS = {
  million: resolve(ROOT, 'public/art/cover-million-overnight.jpg'),
  ambrosia: resolve(ROOT, 'public/art/cover-ambrosia.jpg')
};
const BG = '#060610', CYAN = '#00E5FF', GOLD = '#FFC861', INK = '#F4F7FB', MUTE = '#9FB2C7';

const FORMATS = [
  { name: 'bz-two-albums-x-1600x900', w: 1600, h: 900 },
  { name: 'bz-two-albums-square-1080', w: 1080, h: 1080 },
  { name: 'bz-two-albums-story-1080x1920', w: 1080, h: 1920 }
];

async function render({ name, w, h }) {
  const pad = w * 0.06;
  const gap = w * 0.04;
  const row = h / w < 1.25; // covers side-by-side on wide/square, stacked on story
  const eyebrowSize = Math.round(w * 0.026);
  const titleSize = Math.round(w * 0.05);
  const namesSize = Math.round(w * 0.036);
  const ctaSize = Math.round(w * 0.034);

  // text anchored to top + bottom; covers fit the band between
  const eyebrowY = Math.round(h * 0.10);
  const titleY = Math.round(eyebrowY + eyebrowSize * 1.5 + titleSize);
  const mutedY = Math.round(h - h * 0.07);
  const ctaY = Math.round(mutedY - ctaSize * 1.9);
  const ambrosiaY = Math.round(ctaY - namesSize * 1.5);
  const millionY = Math.round(ambrosiaY - namesSize * 1.35);
  const namesTop = millionY - namesSize;

  const bandTop = titleY + Math.round(h * 0.04);
  const bandBot = namesTop - Math.round(h * 0.04);
  const bandH = bandBot - bandTop;
  const coverSize = Math.round(
    row ? Math.min((w - 2 * pad - gap) / 2, bandH) : Math.min(w - 2 * pad, (bandH - gap) / 2)
  );
  const cov = await Promise.all(
    [COVERS.million, COVERS.ambrosia].map(p =>
      sharp(p).resize(coverSize, coverSize, { fit: 'cover' }).jpeg({ quality: 90 }).toBuffer()
    )
  );
  const blockW = row ? coverSize * 2 + gap : coverSize;
  const blockH = row ? coverSize : coverSize * 2 + gap;
  const blockLeft = Math.round((w - blockW) / 2);
  const blockTop = Math.round(bandTop + (bandH - blockH) / 2);
  const composites = row
    ? [
        { input: cov[0], left: blockLeft, top: blockTop },
        { input: cov[1], left: blockLeft + coverSize + Math.round(gap), top: blockTop }
      ]
    : [
        { input: cov[0], left: blockLeft, top: blockTop },
        { input: cov[1], left: blockLeft, top: blockTop + coverSize + Math.round(gap) }
      ];

  // faint glow baked behind the covers (semi-transparent, fades to nothing)
  const glow = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs>
    <radialGradient id="g" cx="50%" cy="46%" r="55%">
      <stop offset="0%" stop-color="#0c2a37" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${BG}" stop-opacity="0"/>
    </radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;

  // TEXT ONLY — fully transparent background so the covers show through
  const text = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <g font-family="Helvetica, Arial, sans-serif" text-anchor="middle">
      <text x="${w / 2}" y="${eyebrowY}" fill="${CYAN}" font-size="${eyebrowSize}" font-weight="700" letter-spacing="${eyebrowSize * 0.28}">bZ · HUSTLE-GOSPEL · NEWARK</text>
      <text x="${w / 2}" y="${titleY}" fill="${INK}" font-size="${titleSize}" font-weight="800" letter-spacing="1">TWO NEW ALBUMS — OUT NOW</text>
      <text x="${w / 2}" y="${millionY}" fill="${GOLD}" font-size="${namesSize}" font-weight="800">A Million Overnight</text>
      <text x="${w / 2}" y="${ambrosiaY}" fill="${CYAN}" font-size="${namesSize}" font-weight="800">Ambrosia</text>
      <text x="${w / 2}" y="${ctaY}" fill="${INK}" font-size="${ctaSize}" font-weight="700">stream free · <tspan fill="${CYAN}">bz.rocks</tspan></text>
      <text x="${w / 2}" y="${mutedY}" fill="${MUTE}" font-size="${eyebrowSize}" font-weight="500">word-synced lyrics · real-time visualizer · AI DJ</text>
    </g>
  </svg>`;

  const buf = await sharp({ create: { width: w, height: h, channels: 4, background: BG } })
    .composite([
      { input: Buffer.from(glow), left: 0, top: 0 },
      ...composites,
      { input: Buffer.from(text), left: 0, top: 0 }
    ])
    .jpeg({ quality: 88, progressive: true })
    .toBuffer();
  if (buf.length < 12000) throw new Error(`${name} suspiciously small (${buf.length}b) — render failed`);
  const path = resolve(OUT, `${name}.jpg`);
  await writeFile(path, buf);
  console.log(`✓ ${name}.jpg  ${w}x${h}  ${(buf.length / 1024).toFixed(0)}KB  cover=${coverSize}px`);
}

for (const f of FORMATS) await render(f);
console.log('\nDONE — promo creative in public/promo/');
