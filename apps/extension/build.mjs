/**
 * Builds the extension into apps/extension/dist/ — load that folder with
 * chrome://extensions → "Load unpacked".
 *
 *   npm run ext:build        (from the repo root)
 *   npm run ext:watch        rebuild on change
 */
import * as esbuild from 'esbuild';
import { copyFileSync, cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const dataFile = join(here, '../../data/jmdict-en.json');
const watch = process.argv.includes('--watch');

if (!existsSync(dataFile)) {
  console.error('data/jmdict-en.json not found. Run "npm run data:download && npm run data:build" first.');
  process.exit(1);
}

mkdirSync(join(dist, 'data'), { recursive: true });
copyFileSync(join(here, 'manifest.json'), join(dist, 'manifest.json'));
cpSync(join(here, 'icons'), join(dist, 'icons'), { recursive: true });

// Copy the dictionary. Its size + modified time is the data version, so the
// extension re-imports into IndexedDB only when the dictionary changed.
const { size, mtimeMs } = statSync(dataFile);
copyFileSync(dataFile, join(dist, 'data/jmdict-en.json'));
writeFileSync(join(dist, 'data/meta.json'), JSON.stringify({ version: `${size}-${Math.round(mtimeMs)}` }));

// Resolve the core package straight from source (no node_modules link needed).
const alias = { '@chirami/core': join(here, '../../packages/core/src/index.ts') };
const common = { bundle: true, target: 'chrome120', logLevel: 'info', sourcemap: 'inline', alias };
const contexts = await Promise.all([
  esbuild.context({ ...common, entryPoints: [join(here, 'src/background.ts')], outfile: join(dist, 'background.js'), format: 'esm' }),
  esbuild.context({ ...common, entryPoints: [join(here, 'src/content.ts')], outfile: join(dist, 'content.js'), format: 'iife' }),
]);

if (watch) {
  await Promise.all(contexts.map((c) => c.watch()));
  console.log('Watching for changes… (reload the extension in chrome://extensions after changes)');
} else {
  await Promise.all(contexts.map((c) => c.rebuild()));
  await Promise.all(contexts.map((c) => c.dispose()));
  console.log(`Built → ${dist}`);
}
