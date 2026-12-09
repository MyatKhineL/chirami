import { toHiragana } from './normalize.ts';
import type { DictionaryStore, Entry } from './types.ts';

/**
 * Simple in-memory dictionary. Good for tests, the CLI, and the first version
 * of the desktop app. The browser extension will get an IndexedDB store with
 * the same interface later.
 */
export class MemoryDictionary implements DictionaryStore {
  private index = new Map<string, Entry[]>();

  constructor(entries: Iterable<Entry>) {
    for (const entry of entries) this.add(entry);
  }

  add(entry: Entry): void {
    const keys = new Set<string>();
    for (const k of entry.k) keys.add(k);
    for (const r of entry.r) keys.add(toHiragana(r));
    for (const key of keys) {
      const list = this.index.get(key);
      if (list) list.push(entry);
      else this.index.set(key, [entry]);
    }
  }

  get size(): number {
    return this.index.size;
  }

  async getByForm(form: string): Promise<Entry[]> {
    const direct = this.index.get(form) ?? [];
    const hira = toHiragana(form);
    if (hira === form) return direct;
    const viaKana = this.index.get(hira) ?? [];
    if (!direct.length) return viaKana;
    const ids = new Set(direct.map((e) => e.id));
    return [...direct, ...viaKana.filter((e) => !ids.has(e.id))];
  }
}
