import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'public/theme-tools.css');
const banner = '/* Generated from @theme-tools/ui. Do not edit directly. */\n';
const uiStyles = await readFile(
  new URL('../node_modules/@theme-tools/ui/dist/styles.css', import.meta.url),
  'utf8'
);

await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${banner}${uiStyles.trim()}\n`, 'utf8');

console.log(`Wrote ${output}`);
