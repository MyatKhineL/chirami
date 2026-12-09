import { toHiragana } from './normalize.ts';
import type { DictionaryStore, Entry } from './types.ts';

/**
 * Dictionary stored in IndexedDB. Used by the browser extension (and can be
 * used by the Tauri desktop app, whose web view also has IndexedDB).
 *
 * Each entry is stored with a `keys` array (kanji writings + hiragana readings)
 * and a multiEntry index on it, so one index lookup finds every entry written
 * or read as a given string.
 */

const ENTRIES = 'entries';
const META = 'meta';
const KEYS_INDEX = 'keys';

interface StoredEntry extends Entry {
  keys: string[];
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

export function entryKeys(entry: Entry): string[] {
  return [...new Set([...entry.k, ...entry.r.map(toHiragana)])];
}

export class IndexedDbDictionary implements DictionaryStore {
  private constructor(private db: IDBDatabase) {}

  static async open(name = 'chirami'): Promise<IndexedDbDictionary> {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.createObjectStore(ENTRIES, { keyPath: 'id' });
      store.createIndex(KEYS_INDEX, 'keys', { multiEntry: true });
      db.createObjectStore(META);
    };
    return new IndexedDbDictionary(await req(request));
  }

  /** The data version stored by the last complete import, or null. */
  async dataVersion(): Promise<string | null> {
    const tx = this.db.transaction(META, 'readonly');
    return ((await req(tx.objectStore(META).get('dataVersion'))) as string | undefined) ?? null;
  }

  /**
   * Replaces all data. The version is written only after every batch is
   * stored, so an interrupted import is detected and redone next time.
   */
  async import(
    entries: Entry[],
    version: string,
    onProgress?: (fraction: number) => void,
    batchSize = 5000,
  ): Promise<void> {
    {
      const tx = this.db.transaction([ENTRIES, META], 'readwrite');
      tx.objectStore(META).delete('dataVersion');
      tx.objectStore(ENTRIES).clear();
      await done(tx);
    }
    for (let i = 0; i < entries.length; i += batchSize) {
      const tx = this.db.transaction(ENTRIES, 'readwrite');
      const store = tx.objectStore(ENTRIES);
      for (const entry of entries.slice(i, i + batchSize)) {
        const stored: StoredEntry = { ...entry, keys: entryKeys(entry) };
        store.put(stored);
      }
      await done(tx);
      onProgress?.(Math.min(1, (i + batchSize) / entries.length));
    }
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).put(version, 'dataVersion');
    await done(tx);
  }

  async getByForm(form: string): Promise<Entry[]> {
    return (await this.getByForms([form])).get(form) ?? [];
  }

  async getByForms(forms: string[]): Promise<Map<string, Entry[]>> {
    const tx = this.db.transaction(ENTRIES, 'readonly');
    const index = tx.objectStore(ENTRIES).index(KEYS_INDEX);

    // Each form is looked up as written and as hiragana (for katakana words).
    const keys = new Set<string>();
    for (const f of forms) {
      keys.add(f);
      keys.add(toHiragana(f));
    }
    const keyList = [...keys];
    const lists = await Promise.all(
      keyList.map((k) => req(index.getAll(k)) as Promise<StoredEntry[]>),
    );
    const byKey = new Map(keyList.map((k, i) => [k, lists[i]!]));

    const result = new Map<string, Entry[]>();
    for (const f of forms) {
      const seen = new Set<number>();
      const out: Entry[] = [];
      for (const k of new Set([f, toHiragana(f)])) {
        for (const { keys: _keys, ...entry } of byKey.get(k) ?? []) {
          if (seen.has(entry.id)) continue;
          seen.add(entry.id);
          out.push(entry);
        }
      }
      result.set(f, out);
    }
    return result;
  }

  close(): void {
    this.db.close();
  }
}
