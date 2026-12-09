/**
 * Try a lookup from the command line with the full dictionary:
 *
 *   npm run try -- 食べてた
 *   npm run try -- "日本語を勉強しています"
 */
import { readFileSync } from 'node:fs';
import { lookup, MemoryDictionary, type Entry } from '../packages/core/src/index.ts';

const text = process.argv.slice(2).join(' ');
if (!text) {
  console.error('Usage: npm run try -- <Japanese text>');
  process.exit(1);
}

const start = performance.now();
const entries = JSON.parse(readFileSync('data/jmdict-en.json', 'utf8')) as Entry[];
const dict = new MemoryDictionary(entries);
console.log(`Loaded ${entries.length} entries in ${Math.round(performance.now() - start)} ms\n`);

const t = performance.now();
const results = await lookup(dict, text);
const ms = (performance.now() - t).toFixed(1);

if (!results.length) console.log('No match.');
for (const r of results) {
  const head = r.entry.k.length ? `${r.entry.k.join('、')} 【${r.entry.r.join('、')}】` : r.entry.r.join('、');
  console.log(`▸ ${r.matched}  →  ${head}`);
  if (r.reasons.length) console.log(`  (${r.reasons.join(' < ')})`);
  r.entry.s.slice(0, 3).forEach((s, i) => {
    console.log(`  ${i + 1}. [${s.pos.join(', ')}] ${s.g.join('; ')}`);
  });
  console.log();
}
console.log(`Lookup took ${ms} ms`);
