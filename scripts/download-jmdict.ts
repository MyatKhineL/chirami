/**
 * Downloads the English-only JMdict file from EDRDG into data/raw/.
 *
 *   npm run data:download
 *
 * JMdict is © the Electronic Dictionary Research and Development Group and is
 * used under their licence (CC BY-SA 4.0). See https://www.edrdg.org/edrdg/licence.html
 */
import { createWriteStream, mkdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const URL = 'http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz';
const OUT_DIR = 'data/raw';
const OUT_FILE = `${OUT_DIR}/JMdict_e.gz`;

mkdirSync(OUT_DIR, { recursive: true });
console.log(`Downloading ${URL} ...`);

const res = await fetch(URL);
if (!res.ok || !res.body) {
  console.error(`Download failed: HTTP ${res.status}`);
  process.exit(1);
}
await pipeline(Readable.fromWeb(res.body as any), createWriteStream(OUT_FILE));
console.log(`Saved to ${OUT_FILE}. Next: npm run data:build`);
