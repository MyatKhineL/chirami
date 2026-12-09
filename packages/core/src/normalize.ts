/**
 * Text helpers: width normalization, katakana → hiragana, and
 * "where does the Japanese run end" detection.
 */

/** Full-width forms, half-width katakana → full-width, etc. */
export function normalize(text: string): string {
  return text.normalize('NFKC');
}

/** Converts katakana to hiragana. Leaves ー and everything else alone. */
export function toHiragana(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    // ァ (30A1) .. ヶ (30F6)  →  ぁ (3041) .. ゖ (3096)
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCodePoint(code - 0x60);
    } else {
      out += ch;
    }
  }
  return out;
}

const JAPANESE_CHAR =
  /[々-〇぀-ゟ゠-ヿ㐀-䶿一-鿿豈-﫿\u{20000}-\u{2ffff}]/u;

export function isJapaneseChar(ch: string): boolean {
  return JAPANESE_CHAR.test(ch);
}

/** Returns the leading run of Japanese characters (after normalization). */
export function leadingJapanese(text: string, maxLen: number): string {
  let out = '';
  let count = 0;
  for (const ch of normalize(text)) {
    if (count >= maxLen || !isJapaneseChar(ch)) break;
    out += ch;
    count++;
  }
  return out;
}

/**
 * Maps a length in the normalized text back to a length in the original text,
 * so the UI can highlight the right characters (e.g. half-width ﾃﾞ is 2 chars
 * originally but 1 char "デ" after normalization).
 */
export function originalLength(original: string, normalizedPrefix: string): number {
  let best = normalizedPrefix.length;
  const chars = Array.from(original);
  for (let i = 1; i <= chars.length; i++) {
    const prefix = chars.slice(0, i).join('');
    const norm = normalize(prefix);
    if (norm === normalizedPrefix) best = prefix.length;
    else if (norm.length > normalizedPrefix.length) break;
  }
  return best;
}
