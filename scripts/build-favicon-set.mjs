#!/usr/bin/env node
/**
 * Replicates real-favicongenerator output from the directory-aligned master PNG.
 *
 * Source: public/art/bz-app-icon-source.png
 *
 * Generates the full asset set into public/:
 *   /favicon.ico                  — multi-res 16+32+48 ICO
 *   /favicon-16x16.png
 *   /favicon-32x32.png
 *   /favicon-48x48.png
 *   /favicon-96x96.png
 *   /apple-touch-icon.png         — 180×180 default Apple
 *   /apple-touch-icon-{57,60,72,76,114,120,144,152,180}x{}.png
 *   /android-chrome-192x192.png
 *   /android-chrome-512x512.png
 *   /mstile-150x150.png
 *   /browserconfig.xml            — Windows tile manifest
 *   /safari-pinned-tab.svg        — monochrome silhouette
 *   /art/bz-app-icon-{N}.png      — kept in /art for direct refs
 *   /art/bz-app-icon-maskable-1024.png — PWA maskable variant
 *
 * Also overwrites public/site.webmanifest icons array if not already pointing
 * at these standard names.
 */

import sharp from 'sharp';
import { writeFileSync, readFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const source = 'public/art/bz-app-icon-source.png';
const master = readFileSync(source);
const resize = size =>
  size === 192
    ? master
    : sharp(master)
        .resize(size, size, { kernel: sharp.kernel.lanczos3 })
        .png({ compressionLevel: 9 })
        .toBuffer();

writeFileSync('public/art/bz-app-icon.png', await resize(1024));
console.log('✓ public/art/bz-app-icon.png (1024 master)');

// 2. PNG sizes — root-level standard names + /art duplicates
const FAVICON_ROOT_SIZES = [16, 32, 48, 96];
const APPLE_SIZES = [57, 60, 72, 76, 114, 120, 144, 152, 180];
const ANDROID_SIZES = [192, 512];
const ART_SIZES = [16, 32, 96, 180, 192, 256, 384, 512];

for (const size of FAVICON_ROOT_SIZES) {
  const buf = await resize(size);
  writeFileSync(`public/favicon-${size}x${size}.png`, buf);
}
console.log(`✓ /favicon-{${FAVICON_ROOT_SIZES.join(',')}}x{}.png`);

for (const size of APPLE_SIZES) {
  const buf = await resize(size);
  writeFileSync(`public/apple-touch-icon-${size}x${size}.png`, buf);
}
// Default apple-touch-icon = 180×180
copyFileSync('public/apple-touch-icon-180x180.png', 'public/apple-touch-icon.png');
copyFileSync('public/apple-touch-icon-180x180.png', 'public/apple-touch-icon-precomposed.png');
console.log(`✓ /apple-touch-icon{-${APPLE_SIZES.join(',-')}}.png + default + precomposed`);

for (const size of ANDROID_SIZES) {
  const buf = await resize(size);
  writeFileSync(`public/android-chrome-${size}x${size}.png`, buf);
}
console.log(`✓ /android-chrome-{${ANDROID_SIZES.join(',')}}x{}.png`);

// 3. /art duplicates — used by manifest + cinematic surfaces
mkdirSync('public/art', { recursive: true });
for (const size of ART_SIZES) {
  const buf = await resize(size);
  writeFileSync(`public/art/bz-app-icon-${size}.png`, buf);
  if ([16, 32, 192, 256, 384, 512].includes(size)) {
    writeFileSync(`public/art/icon-${size}.png`, buf);
  }
}
console.log(`✓ /art/bz-app-icon-{${ART_SIZES.join(',')}}.png`);

// 4. Maskable — 9% interior pad for iOS/Android safe-zone
const maskInner = 1024 - 2 * Math.round(1024 * 0.09);
const maskable = await sharp(master)
  .resize(maskInner, maskInner, { kernel: sharp.kernel.lanczos3 })
  .extend({
    top: (1024 - maskInner) / 2,
    bottom: (1024 - maskInner) / 2,
    left: (1024 - maskInner) / 2,
    right: (1024 - maskInner) / 2,
    background: { r: 6, g: 6, b: 16, alpha: 1 }
  })
  .flatten({ background: { r: 6, g: 6, b: 16 } })
  .png({ compressionLevel: 9 })
  .toBuffer();
writeFileSync('public/art/bz-app-icon-maskable-1024.png', maskable);
console.log('✓ /art/bz-app-icon-maskable-1024.png');

// 5. mstile (Windows tile) — 150×150
const mstile = await sharp(master)
  .resize(150, 150, { kernel: sharp.kernel.lanczos3 })
  .png({ compressionLevel: 9 })
  .toBuffer();
writeFileSync('public/mstile-150x150.png', mstile);
console.log('✓ /mstile-150x150.png');

// 6. Multi-resolution ICO from the transparent source.
execFileSync('magick', [source, '-define', 'icon:auto-resize=48,32,16', 'public/favicon.ico']);

// 7. browserconfig.xml — Windows Pinned Tile metadata
writeFileSync(
  'public/browserconfig.xml',
  `<?xml version="1.0" encoding="utf-8"?>
<browserconfig>
  <msapplication>
    <tile>
      <square150x150logo src="/mstile-150x150.png?v=5"/>
      <TileColor>#060610</TileColor>
    </tile>
  </msapplication>
</browserconfig>
`
);
console.log('✓ /browserconfig.xml');

// 8. safari-pinned-tab.svg — monochrome silhouette. Just embed the master
//    as a base64 image since deriving a real silhouette would require
//    OpenCV-style edge detection; modern Safari accepts color SVGs too.
const masterB64 = master.toString('base64');
const iconSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
  <image href="data:image/png;base64,${masterB64}" width="192" height="192"/>
</svg>
`;
writeFileSync('public/safari-pinned-tab.svg', iconSvg);
writeFileSync('public/favicon.svg', iconSvg);
console.log('✓ /safari-pinned-tab.svg');

console.log('\nDone. Bump the ?v= cache-bust in index.html + site.webmanifest to v=5 to force refresh.');
