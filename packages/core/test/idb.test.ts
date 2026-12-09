import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IndexedDbDictionary, lookup } from '../src/index.ts';
import { entries } from './fixture.ts';

describe('IndexedDbDictionary', () => {
  it('imports entries and reports progress', async () => {
    const db = await IndexedDbDictionary.open('test-import');
    expect(await db.dataVersion()).toBeNull();
    const progress: number[] = [];
    await db.import(entries, 'v1', (p) => progress.push(p), 5);
    expect(await db.dataVersion()).toBe('v1');
    expect(progress.at(-1)).toBe(1);
    db.close();
  });

  it('gives the same lookup results as the memory dictionary', async () => {
    const db = await IndexedDbDictionary.open('test-lookup');
    await db.import(entries, 'v1');
    const [r] = await lookup(db, '食べさせられた');
    expect(r!.dictForm).toBe('食べる');
    const [tv] = await lookup(db, 'ﾃﾚﾋﾞ');
    expect(tv!.entry.r).toContain('テレビ');
    expect(tv!.entry).not.toHaveProperty('keys');
    db.close();
  });

  it('re-import replaces old data', async () => {
    const db = await IndexedDbDictionary.open('test-reimport');
    await db.import(entries, 'v1');
    await db.import(entries.slice(0, 1), 'v2');
    expect(await db.dataVersion()).toBe('v2');
    expect(await db.getByForm('猫')).toEqual([]);
    db.close();
  });
});
