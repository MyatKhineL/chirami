import { describe, expect, it } from 'vitest';
import { leadingJapanese, originalLength, toHiragana } from '../src/index.ts';

describe('normalize', () => {
  it('converts katakana to hiragana', () => {
    expect(toHiragana('テレビ')).toBe('てれび');
    expect(toHiragana('コーヒー')).toBe('こーひー');
  });

  it('takes only the leading Japanese run', () => {
    expect(leadingJapanese('日本語です。次', 16)).toBe('日本語です');
    expect(leadingJapanese('あいうえおかきくけこ', 4)).toBe('あいうえ');
  });

  it('maps normalized length back to the original text', () => {
    // ﾃﾞ (2 chars) → デ (1 char)
    expect(originalLength('ﾃﾞﾊﾟｰﾄ', 'デ')).toBe(2);
    expect(originalLength('ﾃﾞﾊﾟｰﾄ', 'デパート')).toBe(6);
  });
});
