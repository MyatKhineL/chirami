/**
 * Compact dictionary entry, converted from one JMdict <entry>.
 * Short keys keep the generated JSON small.
 */
export interface Entry {
  /** JMdict ent_seq */
  id: number;
  /** Kanji writings (keb), e.g. ["食べる", "喰べる"] */
  k: string[];
  /** Kana readings (reb), e.g. ["たべる"] */
  r: string[];
  /** Senses (meanings) */
  s: Sense[];
}

export interface Sense {
  /** English glosses */
  g: string[];
  /** Part-of-speech codes from JMdict, e.g. "v1", "v5k", "adj-i", "n", "vs" */
  pos: string[];
  /** Misc codes, e.g. "uk" (usually kana), "col" (colloquial) */
  misc?: string[];
}

/** Anything that can find entries by an exact written form or reading. */
export interface DictionaryStore {
  /**
   * Return entries whose kanji writing equals `form`, or whose reading equals
   * `form` after katakana → hiragana conversion.
   * Async so that IndexedDB (browser) and SQLite (desktop) can implement it.
   */
  getByForm(form: string): Promise<Entry[]>;

  /**
   * Optional batch version of getByForm. Stores with a per-call cost
   * (IndexedDB) should implement it so one hover is one round-trip.
   */
  getByForms?(forms: string[]): Promise<Map<string, Entry[]>>;
}

export interface LookupResult {
  entry: Entry;
  /** Characters of the (original, un-normalized) input that this result covers */
  matchLen: number;
  /** The text that was matched, as it appears in the input */
  matched: string;
  /** Dictionary form that was found, e.g. "食べる" for "食べてた" */
  dictForm: string;
  /**
   * Inflection steps from dictionary form outwards,
   * e.g. ["te-iru (colloquial)", "past"] for 食べてた.
   */
  reasons: string[];
}
