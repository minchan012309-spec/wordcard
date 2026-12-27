// 문제 만들기와 채점. 순수 함수만 둔다.
import { briefMeaning, splitTop } from './word.js';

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

// 띄어쓰기와 부호를 빼고, 끝에 붙는 말(하다, 한, 적인 …)도 떼어 '적극적인'과 '적극적'을 같게 본다.
const koNorm = (s) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
const koBare = (s) => koNorm(s).replace(/다$/, '');
const koStem = (s) => { const t = koNorm(s); const cut = t.replace(/(하는것|하는|되는|시키다|하다|하기|하게|되다|되기|이다|적으로|적인|한|함|된|됨|인|의|적|다)$/, ''); return cut.length >= 2 ? cut : t; };

/** 낱자 하나쯤 잘못 친 것은 봐준다. 짧은 말은 한 낱자로 뜻이 바뀌므로 세 글자부터 봐준다. */
function mistyped(a, b) {
  if (Math.min(a.length, b.length) < 3 || !/^[가-힣]+$/.test(a + b)) return false;
  const [x, y] = [a.normalize('NFD'), b.normalize('NFD')];
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  let j = 0;
  while (j < Math.min(x.length, y.length) - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return Math.max(x.length, y.length) - i - j <= 1;
}

/** '약속[계약]하다' → 약속하다, 계약하다. '(진행) 절차' → 절차, 진행 절차 */
function koForms(part) {
  const out = [part.replace(/\([^)]*\)/g, ''), part.replace(/[()]/g, '')];
  return out.flatMap((s) => {
    const m = /^(.*?)(\S*)\[([^\]]+)\](.*)$/.exec(s);
    return m ? [m[2], ...m[3].split(/[,/]/)].map((x) => `${m[1]}${x.trim()}${m[4]}`) : [s];
  });
}

/** 뜻을 하나씩 쪼갠 것. 같은 말이 두 번 나오면 한 번만 넣는다. */
export function meaningParts(w) {
  const seen = new Set();
  return w.senses.flatMap((s) => splitTop(s.ko).map((text) => ({ n: s.n, text })))
    .filter(({ text }) => { const k = koNorm(text); return k && !seen.has(k) && seen.add(k); });
}

/**
 * 우리말 뜻 채점.
 * @param need 'one' 하나만 써도 정답, 'each' 번호마다 하나씩, 'all' 쪼갠 뜻을 모두
 * @returns {{ok:boolean, hit:string[], wrong:string[], left:string[]}} left는 더 써야 하는 뜻
 */
export function gradeMeaning(w, input, need = 'one') {
  const units = w.senses.flatMap((s) => splitTop(s.ko).map((text) => ({ n: s.n, text, forms: koForms(text) })));
  const found = new Set();
  const match = (text) => {
    const mine = koForms(text).filter(koStem);
    return units.filter((u) => u.forms.some((a) => mine.some((b) => koStem(a) === koStem(b) || mistyped(koBare(a), koBare(b)))));
  };
  // 쉼표 없이 띄어 쓴 답은 낱말 사이를 끊어 모두 맞을 때만 여러 답으로 본다. '필요 없는'의 '필요'만 맞는 일은 없어야 한다.
  const cut = (words) => {
    if (!words.length) return [];
    for (let i = words.length; i > 0; i--) {
      const now = match(words.slice(0, i).join(' '));
      const rest = now.length && cut(words.slice(i));
      if (rest) return [...now, ...rest];
    }
    return null;
  };
  const hit = [];
  const wrong = [];
  for (const text of splitTop(input)) {
    const words = text.split(/\s+/);
    const got = words.length > 8 ? match(text) : cut(words) || [];
    (got.length ? hit : wrong).push(text);
    got.forEach((u) => found.add(u));
  }
  const missing = units.filter((u) => !found.has(u));
  const left = need === 'all' ? missing.map((u) => u.text)
    : need === 'each' ? w.senses.filter((s) => !units.some((u) => u.n === s.n && found.has(u))).map((s) => splitTop(s.ko).join(', ')).filter(Boolean)
      : found.size ? [] : missing.map((u) => u.text);
  return { ok: found.size > 0 && !left.length, hit, wrong, left };
}
export const checkMeaning = (w, input) => gradeMeaning(w, input).ok;

/** 뜻을 쪼갠 보기. 맞는 뜻을 모두 넣고, 헷갈릴 다른 단어의 뜻을 섞어 짝수 개로 맞춘다. */
export function makeParts(target, pool, random = Math.random) {
  const right = meaningParts(target);
  const size = Math.max(6, Math.ceil((right.length + 3) / 2) * 2);
  const lower = (s) => s.toLowerCase();
  const related = new Set([target.word, ...target.syn.map((s) => s.w)].map(lower));
  const pos = new Set(target.senses.map((s) => s.pos));
  const used = new Set(right.flatMap((r) => koForms(r.text)).map(koStem));
  const others = shuffle(pool, random)
    .filter((w) => w.id !== target.id && !related.has(lower(w.word)) && !w.syn.some((s) => lower(s.w) === lower(target.word)))
    .flatMap((w) => w.senses.flatMap((s) => shuffle(splitTop(s.ko), random).slice(0, 1).map((text) => ({ text, same: pos.has(s.pos) }))));
  others.sort((a, b) => b.same - a.same);
  const wrong = [];
  for (const { text } of others) {
    if (right.length + wrong.length >= size) break;
    const stems = koForms(text).map(koStem);
    if (stems.some((x) => !x || used.has(x))) continue;
    stems.forEach((x) => used.add(x));
    wrong.push({ text, right: false });
  }
  return shuffle([...right.map(({ text }) => ({ text, right: true })), ...wrong], random);
}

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

/** 고른 유형을 문제마다 고르게 나눠 준다. fits(단어, 유형)가 거짓이면 그 유형은 내지 않는다. */
export function dealTypes(words, types, fits) {
  let turn = 0;
  return words.map((w) => {
    const order = types.map((_, k) => types[(turn + k) % types.length]);
    const type = order.find((t) => fits(w, t));
    turn += order.indexOf(type) + 1;
    return type;
  });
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
  fail(gap = this.gap) {
    const item = this.queue.shift();
    this.queue.splice(Math.min(gap, this.queue.length), 0, item);
  }
}
