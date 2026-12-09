import { MemoryDictionary, type Entry } from '../src/index.ts';

let id = 1;
function e(k: string[], r: string[], pos: string[], gloss: string): Entry {
  return { id: id++, k, r, s: [{ g: [gloss], pos }] };
}

/** A tiny hand-made dictionary in the same shape as the converted JMdict. */
export const entries: Entry[] = [
  e(['食べる'], ['たべる'], ['v1', 'vt'], 'to eat'),
  e(['見る'], ['みる'], ['v1', 'vt'], 'to see'),
  e(['書く'], ['かく'], ['v5k', 'vt'], 'to write'),
  e(['行く'], ['いく', 'ゆく'], ['v5k-s', 'vi'], 'to go'),
  e(['読む'], ['よむ'], ['v5m', 'vt'], 'to read'),
  e(['話す'], ['はなす'], ['v5s', 'vt'], 'to speak'),
  e(['待つ'], ['まつ'], ['v5t', 'vt'], 'to wait'),
  e(['死ぬ'], ['しぬ'], ['v5n', 'vi'], 'to die'),
  e(['遊ぶ'], ['あそぶ'], ['v5b', 'vi'], 'to play'),
  e(['買う'], ['かう'], ['v5u', 'vt'], 'to buy'),
  e(['泳ぐ'], ['およぐ'], ['v5g', 'vi'], 'to swim'),
  e(['帰る'], ['かえる'], ['v5r', 'vi'], 'to return home'),
  e(['来る'], ['くる'], ['vk', 'vi'], 'to come'),
  e([], ['する'], ['vs-i'], 'to do'),
  e(['勉強'], ['べんきょう'], ['n', 'vs'], 'study'),
  e(['高い'], ['たかい'], ['adj-i'], 'high; expensive'),
  e(['良い'], ['いい', 'よい'], ['adj-ix'], 'good'),
  e(['日本'], ['にほん'], ['n'], 'Japan'),
  e(['日本語'], ['にほんご'], ['n'], 'Japanese language'),
  e([], ['テレビ'], ['n'], 'television'),
  e(['猫'], ['ねこ'], ['n'], 'cat'),
];

export const dict = new MemoryDictionary(entries);
