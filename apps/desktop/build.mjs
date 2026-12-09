/**
 * Builds the desktop popup's web page into apps/desktop/dist/ (Tauri embeds it
 * into the .exe). Called automatically by `tauri build` (beforeBuildCommand).
 */
import * as esbuild from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const dataFile = join(here, '../../data/jmdict-en.json');

if (!existsSync(dataFile)) {
  console.error('data/jmdict-en.json not found. Run "npm run data:download && npm run data:build" first.');
  process.exit(1);
}

mkdirSync(join(dist, 'data'), { recursive: true });
copyFileSync(join(here, 'src/index.html'), join(dist, 'index.html'));

const { size, mtimeMs } = statSync(dataFile);
copyFileSync(dataFile, join(dist, 'data/jmdict-en.json'));
writeFileSync(join(dist, 'data/meta.json'), JSON.stringify({ version: `${size}-${Math.round(mtimeMs)}` }));

await esbuild.build({
  entryPoints: [join(here, 'src/main.ts')],
  outfile: join(dist, 'main.js'),
  bundle: true,
  format: 'esm',
  target: 'chrome120', // WebView2 is Chromium
  alias: { '@chirami/core': join(here, '../../packages/core/src/index.ts') },
  logLevel: 'info',
});
console.log(`Built → ${dist}`);
