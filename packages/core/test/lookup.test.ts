import { describe, expect, it } from 'vitest';
import { lookup } from '../src/index.ts';
import { dict } from './fixture.ts';

/** Returns [matched text, dictionary form] of the best (longest) result. */
async function best(text: string) {
  const [r] = await lookup(dict, text);
  return r ? [r.matched, r.dictForm] : null;
}

describe('lookup — verbs', () => {
  it.each([
    // ichidan
    ['食べる', '食べる'],
    ['食べます', '食べる'],
    ['食べなかった', '食べる'],
    ['食べてた', '食べる'],
    ['食べている', '食べる'],
    ['食べられる', '食べる'],
    ['食べさせられた', '食べる'],
    ['食べたくない', '食べる'],
    ['食べちゃった', '食べる'],
    ['食べれば', '食べる'],
    ['見ろ', '見る'],
    // godan
    ['書きました', '書く'],
    ['書いて', '書く'],
    ['書かなければ', '書く'],
    ['書ける', '書く'],
    ['書かされた', '書く'],
    ['読んでいる', '読む'],
    ['話せる', '話す'],
    ['待った', '待つ'],
    ['死んだ', '死ぬ'],
    ['遊ぼう', '遊ぶ'],
    ['買わない', '買う'],
    ['泳いだ', '泳ぐ'],
    ['帰りたい', '帰る'],
    // irregular
    ['行った', '行く'],
    ['行っておく', '行く'],
    ['来ない', '来る'],
    ['こない', 'くる'],
    ['きた', 'くる'],
    ['しない', 'する'],
  ])('%s → %s', async (text, dictForm) => {
    expect(await best(text)).toEqual([text, dictForm]);
  });

  it('noun + する: 勉強した → 勉強', async () => {
    const results = await lookup(dict, '勉強した');
    expect(results[0]!.matched).toBe('勉強した');
    expect(results[0]!.entry.k).toContain('勉強');
  });
});

describe('lookup — adjectives', () => {
  it.each([
    ['高くなかった', '高い'],
    ['高かった', '高い'],
    ['高ければ', '高い'],
    ['よかった', 'いい'],
  ])('%s → %s', async (text, dictForm) => {
    expect(await best(text)).toEqual([text, dictForm]);
  });
});

describe('lookup — longest match & text handling', () => {
  it('prefers the longest word', async () => {
    const results = await lookup(dict, '日本語を勉強しています');
    expect(results.map((r) => r.matched)).toEqual(['日本語', '日本']);
  });

  it('stops at non-Japanese characters', async () => {
    expect(await best('猫, dog')).toEqual(['猫', '猫']);
  });

  it('returns nothing for non-Japanese text', async () => {
    expect(await lookup(dict, 'hello')).toEqual([]);
  });

  it('handles half-width katakana', async () => {
    const [r] = await lookup(dict, 'ﾃﾚﾋﾞを見る');
    expect(r!.entry.r).toContain('テレビ');
    expect(r!.matched).toBe('ﾃﾚﾋﾞ');
  });

  it('records the inflection reasons', async () => {
    const [r] = await lookup(dict, '食べてた');
    expect(r!.reasons).toContain('past');
    expect(r!.reasons.some((x) => x.startsWith('te-iru'))).toBe(true);
  });

  it('does not invent words: 書か + ない is not "書かる"', async () => {
    const results = await lookup(dict, '書かない');
    expect(results.every((r) => r.dictForm !== '書かる')).toBe(true);
  });
});
