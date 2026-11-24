import { readFile, writeFile } from 'node:fs/promises';

const banner = '/* Generated from @theme-tools/ui. Do not edit directly. */\n';
const uiStyles = await readFile(
  new URL('../node_modules/@theme-tools/ui/dist/styles.css', import.meta.url),
  'utf8'
);
await writeFile(new URL('../src/theme-tools.css', import.meta.url), `${banner}${uiStyles.trim()}\n`);
