/**
 * Alternative to build-jmdict.ts: converts the JSON release of
 * scriptin/jmdict-simplified (same JMdict data, hosted on GitHub) into the
 * compact JSON that @chirami/core reads. Useful when ftp.edrdg.org is blocked.
 *
 *   1. Download jmdict-eng-<version>.json.zip from
 *      https://github.com/scriptin/jmdict-simplified/releases/latest
 *   2. Unzip it
 *   3. npm run data:build:simplified -- path/to/jmdict-eng-<version>.json
 *
 * Output: data/jmdict-en.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Entry, Sense } from '../packages/core/src/types.ts';

interface SimplifiedWord {
  id: string;
  kanji: { text: string }[];
  kana: { text: string }[];
  sense: {
    partOfSpeech: string[];
    misc: string[];
    gloss: { text: string }[];
  }[];
}

const input = process.argv[2];
if (!input) {
  console.error('Usage: npm run data:build:simplified -- path/to/jmdict-eng-x.y.z.json');
  process.exit(1);
}

const source = JSON.parse(readFileSync(input, 'utf8')) as { words: SimplifiedWord[] };

const entries: Entry[] = source.words.map((w) => ({
  id: Number(w.id),
  k: w.kanji.map((k) => k.text),
  r: w.kana.map((r) => r.text),
  s: w.sense.map((s) => {
    const sense: Sense = { g: s.gloss.map((g) => g.text), pos: s.partOfSpeech };
    if (s.misc.length) sense.misc = s.misc;
    return sense;
  }),
}));

writeFileSync('data/jmdict-en.json', '[\n' + entries.map((e) => JSON.stringify(e)).join(',\n') + '\n]\n');
console.log(`Done: ${entries.length} entries → data/jmdict-en.json`);
