// 시험지 문제 뽑기. 순수 함수만 둔다. 몇 문제를 쓸지는 인쇄 화면이 한 장에 맞춰 정한다.
import { shuffle } from './quiz.js';
import { headwordPattern } from './importer.js';
import { briefMeaning } from './word.js';

export const SECTIONS = ['meaning', 'syn', 'ant', 'cloze'];
const LONG = 120;
const FEW = 6;

/** 'give up' → [['g', 5], ['u', 3]]처럼 낱말마다 첫 글자와 밑줄 길이 */
export const firstLetters = (text) => text.split(/\s+/).map((w) => w[0]);

/**
 * 영역마다 쓸 수 있는 문제를 모두 섞어 돌려준다. 앞에서부터 필요한 만큼 잘라 쓴다.
 * 같은 단어가 여러 영역에 몰리지 않도록 영역마다 다른 곳에서 시작한다.
 */
export function buildExam(words, random = Math.random) {
  const base = shuffle(words.filter((w) => w.senses.length), random);
  const half = Math.floor(base.length / 2);
  const turned = [...base.slice(half), ...base.slice(0, half)];

  const related = (side) => turned.map((w) => {
    if (!w[side].length) return null;     // 유의어·반의어가 없는 단어는 문제로 내지 않는다
    // 뜻이 여러 개면 한 가지 뜻의 것만 묶어서 묻는다.
    const numbers = [...new Set(w[side].map((r) => r.n))];
    const n = numbers[Math.floor(random() * numbers.length)];
    return { word: w.word, answers: w[side].filter((r) => r.n === n).slice(0, 2).map((r) => r.w) };
  }).filter(Boolean);

  const cloze = [...base].reverse().map((w) => {
    const re = headwordPattern(w.word);
    const found = re ? w.ex.map((e) => ({ e, m: re.exec(e.en) })).filter((x) => x.m) : [];
    if (!found.length) return null;
    const short = found.filter((x) => x.e.en.length <= LONG);
    const { e, m } = short.length ? short[Math.floor(random() * short.length)]
      : found.reduce((a, b) => (b.e.en.length < a.e.en.length ? b : a));
    return {
      word: w.word, answer: m[0], length: e.en.length,
      before: e.en.slice(0, m.index),
      // 같은 문장에 표제어가 또 나오면 답이 보이므로 함께 가린다.
      after: e.en.slice(m.index + m[0].length).replace(new RegExp(re.source, 'gi'), '＿＿＿'),
    };
  }).filter(Boolean);
  // 긴 예문은 자리가 남을 때만 쓴다.
  cloze.sort((a, b) => (a.length > LONG) - (b.length > LONG));

  return {
    meaning: base.map((w) => ({ word: w.word, answer: briefMeaning(w) })),
    syn: related('syn'), ant: related('ant'), cloze,
    order: new Map(shuffle(cloze.map((c) => c.word), random).map((w, i) => [w, i])),
  };
}

/** 보기 상자에 넣을 단어. 문제 순서와 상관없이 섞여 있다. */
export const wordBank = (exam, n) => exam.cloze.slice(0, n).map((c) => c.word)
  .sort((a, b) => exam.order.get(a) - exam.order.get(b));

/**
 * 한 장에 들어가는 가장 많은 문항 수를 찾는다.
 * @param want 영역별 원하는 문항 수, @param fits (counts) => 한 장에 들어가는지
 */
export function fitCounts(want, fits) {
  if (fits(want)) return want;
  // 반의어처럼 원래 몇 개 없는 영역은 되도록 줄이지 않는다.
  const keep = Object.fromEntries(SECTIONS.map((k) => [k, Math.min(want[k], FEW)]));
  const floor = fits(keep) ? keep : Object.fromEntries(SECTIONS.map((k) => [k, 0]));
  const scaled = (s) => Object.fromEntries(SECTIONS.map((k) => [k, Math.max(floor[k], Math.floor(want[k] * s))]));
  let low = 0, high = 1;
  for (let i = 0; i < 7; i++) {
    const mid = (low + high) / 2;
    if (fits(scaled(mid))) low = mid; else high = mid;
  }
  let best = scaled(low);
  // 남은 자리를 한 문제씩 채운다.
  for (let grown = true; grown;) {
    grown = false;
    for (const k of SECTIONS) {
      if (best[k] >= want[k]) continue;
      const next = { ...best, [k]: best[k] + 1 };
      if (fits(next)) { best = next; grown = true; }
    }
  }
  return best;
}
