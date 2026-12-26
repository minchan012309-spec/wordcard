// 문제 만들기와 채점. 순수 함수만 둔다.
import { briefMeaning } from './word.js';

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const norm = (s) => s.toLowerCase()
  .replace(/[‘’`´]/g, "'").replace(/[~…]|\.\.\./g, ' ').replace(/[-‐–]/g, ' ')
  .replace(/[.,!?]+$/, '').replace(/\s+/g, ' ').trim();

/** 'learn (to do)', 'grey / gray' 처럼 괄호나 빗금이 있으면 어느 쪽으로 써도 맞게 한다. */
export function acceptedAnswers(word) {
  const out = new Set();
  for (const part of [word, ...word.split('/')]) {
    out.add(norm(part));
    out.add(norm(part.replace(/\([^)]*\)/g, ' ')));
    out.add(norm(part.replace(/[()]/g, '')));
  }
  out.delete('');
  return out;
}

export const checkSpelling = (word, input) => acceptedAnswers(word).has(norm(input));

/**
 * 객관식 보기를 만든다. 뜻이 같거나 유의어인 단어는 오답 보기로 쓰지 않는다.
 * @returns 정답을 포함해 섞은 단어 목록 (최대 size개)
 */
export function makeChoices(target, pool, size = 4, random = Math.random) {
  const lower = (s) => s.toLowerCase();
  const related = new Set([target.word, ...target.syn.map((s) => s.w)].map(lower));
  const meanings = new Set([norm(briefMeaning(target))]);
  const others = shuffle(pool, random).filter((w) =>
    w.id !== target.id && w.senses.length && !related.has(lower(w.word))
    && !w.syn.some((s) => lower(s.w) === lower(target.word)));
  // 품사가 같은 단어를 먼저 써서 품사만 보고 찍지 못하게 한다.
  const pos = target.senses[0]?.pos;
  others.sort((a, b) => (b.senses[0].pos === pos) - (a.senses[0].pos === pos));
  const wrong = [];
  for (const w of others) {
    if (wrong.length === size - 1) break;
    const m = norm(briefMeaning(w));
    if (meanings.has(m)) continue;
    meanings.add(m);
    wrong.push(w);
  }
  return shuffle([target, ...wrong], random);
}

/** 테스트 출제 순서: random 랜덤, order 단어장 순서, star 북마크한 단어 먼저 */
export function pickQuestions(words, order, count, isStarred, random = Math.random) {
  const all = order === 'order' ? words
    : order === 'star' ? [...shuffle(words.filter(isStarred), random), ...shuffle(words.filter((w) => !isStarred(w)), random)]
      : shuffle(words, random);
  return all.slice(0, count || all.length);
}

/** 다 맞힐 때까지 도는 줄. 틀린 단어는 몇 문제 뒤에 다시 나온다. */
export class LoopQueue {
  constructor(items, gap = 4) {
    this.queue = [...items];
    this.total = items.length;
    this.gap = gap;
  }
  get current() { return this.queue[0]; }
  get done() { return this.total - this.queue.length; }
  pass() { this.queue.shift(); }
  fail() {
    const item = this.queue.shift();
    this.queue.splice(Math.min(this.gap, this.queue.length), 0, item);
  }
}
