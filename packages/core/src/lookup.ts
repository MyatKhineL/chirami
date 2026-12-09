import { deinflect, WordType, type Candidate } from './deinflect.ts';
import { leadingJapanese, originalLength } from './normalize.ts';
import type { DictionaryStore, Entry, LookupResult } from './types.ts';

export interface LookupOptions {
  /** How many characters after the cursor to consider. 10ten uses ~16. */
  maxLength?: number;
  /** Maximum number of entries to return. */
  maxResults?: number;
}

/**
 * Looks up the word at the start of `text` (the text right after the mouse
 * cursor). Tries the longest substring first, then shorter ones, and
 * deinflects each one. Results are sorted longest match first.
 *
 *   lookup(dict, "食べてたけど…")  →  [{ dictForm: "食べる", matched: "食べてた", ... }, ...]
 *
 * All candidate words are collected first and fetched from the store in one
 * batch, so IndexedDB needs only one round-trip per hover.
 */
export async function lookup(
  dict: DictionaryStore,
  text: string,
  options: LookupOptions = {},
): Promise<LookupResult[]> {
  const maxLength = options.maxLength ?? 16;
  const maxResults = options.maxResults ?? 10;

  const japanese = leadingJapanese(text, maxLength);
  if (!japanese) return [];

  // 1. Every substring (longest first) and its deinflected candidates.
  const chars = Array.from(japanese);
  const attempts: { substr: string; candidates: Candidate[] }[] = [];
  const words = new Set<string>();
  for (let len = chars.length; len > 0; len--) {
    const substr = chars.slice(0, len).join('');
    const candidates = deinflect(substr);
    attempts.push({ substr, candidates });
    for (const c of candidates) {
      words.add(c.word);
      const noun = suruNoun(c);
      if (noun) words.add(noun);
    }
  }

  // 2. One batch fetch.
  const found = await fetchForms(dict, [...words]);

  // 3. Assemble results in order.
  const results: LookupResult[] = [];
  const seenIds = new Set<number>();
  outer: for (const { substr, candidates } of attempts) {
    for (const candidate of candidates) {
      for (const entry of matchingEntries(found, candidate)) {
        if (seenIds.has(entry.id)) continue;
        seenIds.add(entry.id);
        const origLen = originalLength(text, substr);
        results.push({
          entry,
          matchLen: origLen,
          matched: text.slice(0, origLen),
          dictForm: candidate.word,
          reasons: candidate.reasons,
        });
        if (results.length >= maxResults) break outer;
      }
    }
  }
  return results;
}

async function fetchForms(dict: DictionaryStore, forms: string[]): Promise<Map<string, Entry[]>> {
  if (dict.getByForms) return dict.getByForms(forms);
  const lists = await Promise.all(forms.map((f) => dict.getByForm(f)));
  return new Map(forms.map((f, i) => [f, lists[i]!]));
}

/** 勉強する → 勉強 (to look up nouns that take する) */
function suruNoun(c: Candidate): string | null {
  if (
    c.reasons.length > 0 &&
    c.type & WordType.SuruVerb &&
    c.word.endsWith('する') &&
    c.word.length > 2
  ) {
    return c.word.slice(0, -2);
  }
  return null;
}

function matchingEntries(found: Map<string, Entry[]>, candidate: Candidate): Entry[] {
  const out: Entry[] = [];
  const isRaw = candidate.reasons.length === 0;
  for (const entry of found.get(candidate.word) ?? []) {
    if (isRaw || entryMatchesType(entry, candidate.type)) out.push(entry);
  }
  const noun = suruNoun(candidate);
  if (noun) {
    for (const entry of found.get(noun) ?? []) {
      if (allPos(entry).has('vs')) out.push(entry);
    }
  }
  return out;
}

function allPos(entry: Entry): Set<string> {
  const set = new Set<string>();
  for (const sense of entry.s) for (const p of sense.pos) set.add(p);
  return set;
}

/** Does the JMdict part-of-speech of `entry` fit the deinflected word type? */
export function entryMatchesType(entry: Entry, type: number): boolean {
  const pos = allPos(entry);
  if (type & WordType.IchidanVerb && (pos.has('v1') || pos.has('v1-s'))) return true;
  if (type & WordType.GodanVerb && [...pos].some((p) => p.startsWith('v5'))) return true;
  if (type & WordType.KuruVerb && pos.has('vk')) return true;
  if (type & WordType.SuruVerb && (pos.has('vs-i') || pos.has('vs-s'))) return true;
  if (type & WordType.IAdj && (pos.has('adj-i') || pos.has('adj-ix'))) return true;
  return false;
}
