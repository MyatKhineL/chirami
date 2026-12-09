/**
 * Deinflection: turns an inflected word back into candidate dictionary forms.
 *
 *   食べてた  →  食べている → 食べて → 食べる   (ichidan verb)
 *   書かなかった → 書かない → 書く             (godan verb)
 *
 * Each candidate carries a `type` bit-set saying what kind of word it must be
 * in the dictionary (ichidan verb, godan verb, i-adjective ...). The lookup step
 * checks that against the entry's part-of-speech, which filters out nonsense
 * candidates like 書か + ない → "書かる".
 *
 * The approach is the classic one used by Rikaichan / 10ten: a table of
 * suffix-replacement rules applied repeatedly.
 */

// ---- Word types -------------------------------------------------------------

export const WordType = {
  /** Ichidan verb, dictionary form (食べる) */
  IchidanVerb: 1 << 0,
  /** Godan verb, dictionary form (書く) */
  GodanVerb: 1 << 1,
  /** くる / 来る */
  KuruVerb: 1 << 2,
  /** する (and noun + する) */
  SuruVerb: 1 << 3,
  /** i-adjective, dictionary form (高い) — also ない, たい forms */
  IAdj: 1 << 4,
  /** Only the raw input text has this; used by "outermost-only" endings like ば */
  Initial: 1 << 5,
  /** A て / で form (食べて, 読んで) */
  TeForm: 1 << 6,
  /** A た / だ form (食べた, 読んだ) */
  TaForm: 1 << 7,
} as const;

/** The raw input could be any of these. */
const ALL = 0xff;

/** Types that can be the final, dictionary-form result. */
export const DICTIONARY_TYPES =
  WordType.IchidanVerb |
  WordType.GodanVerb |
  WordType.KuruVerb |
  WordType.SuruVerb |
  WordType.IAdj;

export interface DeinflectRule {
  /** Inflected suffix */
  from: string;
  /** Replacement suffix */
  to: string;
  /** The current word must have one of these types for the rule to apply */
  fromType: number;
  /** Type of the word after applying the rule */
  toType: number;
  /** Human readable name of this inflection */
  reason: string;
}

export interface Candidate {
  word: string;
  type: number;
  /** Reasons from dictionary form outwards */
  reasons: string[];
}

// ---- Rule table -------------------------------------------------------------

const { IchidanVerb, GodanVerb, KuruVerb, SuruVerb, IAdj, Initial, TeForm, TaForm } =
  WordType;

const rules: DeinflectRule[] = [];

function rule(from: string, to: string, fromType: number, toType: number, reason: string) {
  rules.push({ from, to, fromType, toType, reason });
}

/** Describes how one verb class conjugates. All strings are suffixes. */
interface VerbClass {
  dict: string; // る / く / する / 来る ...
  type: number;
  i: string; // masu stem: 食べ / 書き / し
  a: string; // nai stem:  食べ / 書か / し
  e: string; // ba stem:   食べれ / 書け / すれ
  volitional: string; // 食べよう / 書こう / しよう
  imperative: string[]; // 食べろ / 書け / しろ
  te: string;
  ta: string;
  passive: string; // 食べられる / 書かれる / される
  causative: string; // 食べさせる / 書かせる / させる
  potential?: string; // 書ける (godan only)
  causativePassiveShort?: string; // 書かされる (godan, not す)
}

function addVerbClass(v: VerbClass) {
  const D = v.dict;
  const T = v.type;
  // polite
  rule(v.i + 'ます', D, Initial, T, 'polite');
  rule(v.i + 'ました', D, Initial, T, 'polite past');
  rule(v.i + 'ません', D, Initial, T, 'polite negative');
  rule(v.i + 'ませんでした', D, Initial, T, 'polite past negative');
  rule(v.i + 'ましょう', D, Initial, T, 'polite volitional');
  rule(v.i + 'ませ', D, Initial, T, 'polite imperative');
  // masu-stem helpers
  rule(v.i + 'たい', D, IAdj, T, 'want to');
  rule(v.i + 'ながら', D, Initial, T, 'while');
  rule(v.i + 'なさい', D, Initial, T, 'polite command');
  rule(v.i + 'すぎる', D, IchidanVerb, T, 'too much');
  rule(v.i + 'そう', D, Initial, T, 'looks like');
  rule(v.i + '方', D, Initial, T, 'way of');
  rule(v.i + 'かた', D, Initial, T, 'way of');
  // negative
  rule(v.a + 'ない', D, IAdj, T, 'negative');
  rule(v.a + 'ず', D, Initial, T, 'negative (written)');
  rule(v.a + 'ずに', D, Initial, T, 'without doing');
  rule(v.a + 'ん', D, Initial, T, 'negative (colloquial)');
  // other forms
  rule(v.e + 'ば', D, Initial, T, 'conditional');
  rule(v.volitional, D, Initial, T, 'volitional');
  for (const imp of v.imperative) rule(imp, D, Initial, T, 'imperative');
  rule(v.te, D, TeForm, T, 'te-form');
  rule(v.ta, D, TaForm, T, 'past');
  rule(v.passive, D, IchidanVerb, T, 'passive / potential');
  rule(v.causative, D, IchidanVerb, T, 'causative');
  if (v.potential) rule(v.potential, D, IchidanVerb, T, 'potential');
  if (v.causativePassiveShort)
    rule(v.causativePassiveShort, D, IchidanVerb, T, 'causative passive');
}

// Godan verbs: [dict, i, a, e, o, te, ta]
const GODAN: [string, string, string, string, string, string, string][] = [
  ['う', 'い', 'わ', 'え', 'お', 'って', 'った'],
  ['く', 'き', 'か', 'け', 'こ', 'いて', 'いた'],
  ['ぐ', 'ぎ', 'が', 'げ', 'ご', 'いで', 'いだ'],
  ['す', 'し', 'さ', 'せ', 'そ', 'して', 'した'],
  ['つ', 'ち', 'た', 'て', 'と', 'って', 'った'],
  ['ぬ', 'に', 'な', 'ね', 'の', 'んで', 'んだ'],
  ['ぶ', 'び', 'ば', 'べ', 'ぼ', 'んで', 'んだ'],
  ['む', 'み', 'ま', 'め', 'も', 'んで', 'んだ'],
  ['る', 'り', 'ら', 'れ', 'ろ', 'って', 'った'],
];

for (const [dict, i, a, e, o, te, ta] of GODAN) {
  addVerbClass({
    dict,
    type: GodanVerb,
    i,
    a,
    e,
    volitional: o + 'う',
    imperative: [e],
    te,
    ta,
    passive: a + 'れる',
    causative: a + 'せる',
    potential: e + 'る',
    causativePassiveShort: dict === 'す' ? undefined : a + 'される',
  });
}

// 行く is irregular: 行って / 行った (not 行いて)
for (const stem of ['行', 'い', '逝', 'ゆ']) {
  rule(stem + 'って', stem + 'く', TeForm, GodanVerb, 'te-form');
  rule(stem + 'った', stem + 'く', TaForm, GodanVerb, 'past');
}

// Ichidan verbs (食べる): stem is just the part before る
addVerbClass({
  dict: 'る',
  type: IchidanVerb,
  i: '',
  a: '',
  e: 'れ',
  volitional: 'よう',
  imperative: ['ろ', 'よ'],
  te: 'て',
  ta: 'た',
  passive: 'られる',
  causative: 'させる',
});
// ら抜き言葉: 食べれる (colloquial potential)
rule('れる', 'る', IchidanVerb, IchidanVerb, 'potential (colloquial)');
// short causative 食べさす
rule('さす', 'る', GodanVerb, IchidanVerb, 'causative (short)');

// する
addVerbClass({
  dict: 'する',
  type: SuruVerb,
  i: 'し',
  a: 'し',
  e: 'すれ',
  volitional: 'しよう',
  imperative: ['しろ', 'せよ'],
  te: 'して',
  ta: 'した',
  passive: 'される',
  causative: 'させる',
});
rule('せず', 'する', Initial, SuruVerb, 'negative (written)');
rule('せずに', 'する', Initial, SuruVerb, 'without doing');

// くる / 来る
for (const [k, ko, ku] of [
  ['き', 'こ', 'く'],
  ['来', '来', '来'],
] as const) {
  addVerbClass({
    dict: ku + 'る',
    type: KuruVerb,
    i: k,
    a: ko,
    e: ku + 'れ',
    volitional: ko + 'よう',
    imperative: [ko + 'い'],
    te: k + 'て',
    ta: k + 'た',
    passive: ko + 'られる',
    causative: ko + 'させる',
  });
}

// i-adjectives (高い). ない and たい forms also behave like this.
rule('くない', 'い', IAdj, IAdj, 'negative');
rule('かった', 'い', TaForm, IAdj, 'past');
rule('くて', 'い', TeForm, IAdj, 'te-form');
rule('ければ', 'い', Initial, IAdj, 'conditional');
rule('く', 'い', Initial, IAdj, 'adverb');
rule('さ', 'い', Initial, IAdj, 'noun (-ness)');
rule('そう', 'い', Initial, IAdj, 'looks like');
rule('すぎる', 'い', IchidanVerb, IAdj, 'too much');
rule('くなる', 'い', GodanVerb, IAdj, 'become');
rule('かろう', 'い', Initial, IAdj, 'presumptive');
rule('きゃ', 'い', Initial, IAdj, 'conditional (colloquial)');
// いい is irregular: よかった, よくない ...
rule('よかった', 'いい', TaForm, IAdj, 'past');
rule('よくない', 'いい', IAdj, IAdj, 'negative');
rule('よくて', 'いい', TeForm, IAdj, 'te-form');
rule('よければ', 'いい', Initial, IAdj, 'conditional');
rule('よく', 'いい', Initial, IAdj, 'adverb');
rule('なきゃ', 'ない', Initial, IAdj, 'must (colloquial)');
rule('なくちゃ', 'ない', Initial, IAdj, 'must (colloquial)');

// て-form auxiliaries
rule('ている', 'て', IchidanVerb, TeForm, 'te-iru (ongoing)');
rule('でいる', 'で', IchidanVerb, TeForm, 'te-iru (ongoing)');
rule('てる', 'て', IchidanVerb, TeForm, 'te-iru (colloquial)');
rule('でる', 'で', IchidanVerb, TeForm, 'te-iru (colloquial)');
rule('ておく', 'て', GodanVerb, TeForm, 'te-oku (in advance)');
rule('でおく', 'で', GodanVerb, TeForm, 'te-oku (in advance)');
rule('とく', 'て', GodanVerb, TeForm, 'te-oku (colloquial)');
rule('どく', 'で', GodanVerb, TeForm, 'te-oku (colloquial)');
rule('てしまう', 'て', GodanVerb, TeForm, 'te-shimau (completely)');
rule('でしまう', 'で', GodanVerb, TeForm, 'te-shimau (completely)');
rule('ちゃう', 'て', GodanVerb, TeForm, 'te-shimau (colloquial)');
rule('じゃう', 'で', GodanVerb, TeForm, 'te-shimau (colloquial)');
rule('てある', 'て', GodanVerb, TeForm, 'te-aru (has been done)');
rule('である', 'で', GodanVerb, TeForm, 'te-aru (has been done)');
rule('てみる', 'て', IchidanVerb, TeForm, 'te-miru (try)');
rule('でみる', 'で', IchidanVerb, TeForm, 'te-miru (try)');
rule('てください', 'て', Initial, TeForm, 'please do');
rule('でください', 'で', Initial, TeForm, 'please do');
rule('てくれる', 'て', IchidanVerb, TeForm, 'te-kureru (for me)');
rule('でくれる', 'で', IchidanVerb, TeForm, 'te-kureru (for me)');
rule('てもらう', 'て', GodanVerb, TeForm, 'te-morau (have done)');
rule('でもらう', 'で', GodanVerb, TeForm, 'te-morau (have done)');
rule('てあげる', 'て', IchidanVerb, TeForm, 'te-ageru (for someone)');
rule('であげる', 'で', IchidanVerb, TeForm, 'te-ageru (for someone)');
rule('ても', 'て', Initial, TeForm, 'even if');
rule('でも', 'で', Initial, TeForm, 'even if');
rule('ては', 'て', Initial, TeForm, 'te-wa');

// た-form auxiliaries
rule('たら', 'た', Initial, TaForm, 'if / when');
rule('だら', 'だ', Initial, TaForm, 'if / when');
rule('たり', 'た', Initial, TaForm, 'doing things like');
rule('だり', 'だ', Initial, TaForm, 'doing things like');

/** Exposed for tests / debugging. */
export const DEINFLECT_RULES: readonly DeinflectRule[] = rules;

// Group rules by the length of `from`, longest first, for faster matching.
const rulesByLength = new Map<number, DeinflectRule[]>();
for (const r of rules) {
  const list = rulesByLength.get(r.from.length) ?? [];
  list.push(r);
  rulesByLength.set(r.from.length, list);
}
const ruleLengths = [...rulesByLength.keys()].sort((a, b) => b - a);

const MAX_DEPTH = 8;

/**
 * Returns all candidate dictionary forms for `word`, including `word` itself
 * (with no reasons) as the first candidate.
 */
export function deinflect(word: string): Candidate[] {
  const results: Candidate[] = [{ word, type: ALL, reasons: [] }];
  const seen = new Map<string, number>([[word, ALL]]);

  for (let i = 0; i < results.length; i++) {
    const current = results[i]!;
    if (current.reasons.length >= MAX_DEPTH) continue;

    for (const len of ruleLengths) {
      if (len > current.word.length) continue;
      const suffix = current.word.slice(-len);
      for (const r of rulesByLength.get(len)!) {
        if (r.from !== suffix) continue;
        if (!(current.type & r.fromType)) continue;

        const newWord = current.word.slice(0, -len) + r.to;
        if (!newWord) continue;

        // Skip if we've already produced this word with these types.
        const prevTypes = seen.get(newWord) ?? 0;
        if ((prevTypes & r.toType) === r.toType) continue;
        seen.set(newWord, prevTypes | r.toType);

        results.push({
          word: newWord,
          type: r.toType,
          reasons: [r.reason, ...current.reasons],
        });
      }
    }
  }

  return results;
}
