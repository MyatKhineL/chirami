/**
 * Converts JMdict_e (XML, optionally .gz) into the compact JSON that
 * @chirami/core reads.
 *
 *   npm run data:build                       # reads data/raw/JMdict_e.gz
 *   npm run data:build -- path/to/JMdict_e   # or a file you downloaded yourself
 *
 * Output: data/jmdict-en.json  (an array of Entry objects)
 *
 * JMdict puts one element per line, so a simple line-based parser is enough
 * and much faster than a full XML parser.
 */
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import type { Entry, Sense } from '../packages/core/src/types.ts';

const input = process.argv[2] ?? 'data/raw/JMdict_e.gz';
const output = 'data/jmdict-en.json';

if (!existsSync(input)) {
  console.error(`Not found: ${input}\nRun "npm run data:download" first.`);
  process.exit(1);
}

let stream: NodeJS.ReadableStream = createReadStream(input);
if (input.endsWith('.gz')) stream = stream.pipe(createGunzip());
const lines = createInterface({ input: stream, crlfDelay: Infinity });

const out = createWriteStream(output);
out.write('[\n');

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** "&v1;" → "v1" (JMdict uses DTD entities for codes); "&amp;" → "&". */
function decode(text: string): string {
  return text.replace(/&([\w-]+);/g, (_, name: string) => XML_ENTITIES[name] ?? name);
}

const ELEMENT = /^<(\w+)(?:\s[^>]*)?>(.*)<\/\1>$/;

let entry: Entry | null = null;
let sense: Sense | null = null;
let lastPos: string[] = [];
let count = 0;

for await (const raw of lines) {
  const line = raw.trim();

  if (line === '<entry>') {
    entry = { id: 0, k: [], r: [], s: [] };
    lastPos = [];
    continue;
  }
  if (!entry) continue;

  if (line === '<sense>') {
    sense = { g: [], pos: [] };
    continue;
  }
  if (line === '</sense>') {
    if (sense) {
      // In JMdict, a sense with no <pos> uses the previous sense's <pos>.
      if (sense.pos.length) lastPos = sense.pos;
      else sense.pos = lastPos;
      if (!sense.misc?.length) delete sense.misc;
      entry.s.push(sense);
    }
    sense = null;
    continue;
  }
  if (line === '</entry>') {
    out.write((count ? ',\n' : '') + JSON.stringify(entry));
    count++;
    if (count % 20000 === 0) console.log(`  ${count} entries...`);
    entry = null;
    continue;
  }

  const m = ELEMENT.exec(line);
  if (!m) continue;
  const tag = m[1]!;
  const value = decode(m[2]!);

  switch (tag) {
    case 'ent_seq':
      entry.id = Number(value);
      break;
    case 'keb':
      entry.k.push(value);
      break;
    case 'reb':
      entry.r.push(value);
      break;
    case 'pos':
      sense?.pos.push(value);
      break;
    case 'misc':
      if (sense) (sense.misc ??= []).push(value);
      break;
    case 'gloss':
      sense?.g.push(value);
      break;
  }
}

out.end('\n]\n');
await new Promise<void>((resolve) => out.on('finish', () => resolve()));
console.log(`Done: ${count} entries → ${output}`);
