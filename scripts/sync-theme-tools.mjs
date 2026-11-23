import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_THEME_CSS } from '@theme-tools/themes/css';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'public/theme-tools.css');
const banner = '/* Generated from @theme-tools/themes. Do not edit directly. */\n';

await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${banner}${DEFAULT_THEME_CSS.trim()}\n`, 'utf8');

console.log(`Wrote ${output}`);
