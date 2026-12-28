// 문제 만들기와 채점. 순수 함수만 둔다.
import { briefMeaning, bySense, splitTop } from './word.js';
import { shapeOf, reshape } from './inflect.js';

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
const koNorm = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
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

/** 따로 외워야 하는 뜻끼리 묶는다. need가 'all'이면 쉼표까지 나눈 뜻마다, 'each'면 번호마다, 'one'이면 모두 한 덩어리 */
function meaningGroups(w, need) {
  const groups = new Map();
  for (const s of w.senses) for (const text of splitTop(s.ko)) {
    if (!koNorm(text)) continue;
    const key = need === 'one' ? '' : need === 'each' ? s.n : koNorm(text);
    groups.set(key, [...(groups.get(key) || []), { text, forms: koForms(text) }]);
  }
  return groups.size ? [...groups.values()] : [[{ text: briefMeaning(w), forms: [] }]];
}
/** 보기나 빈칸에 쓸 뜻들. 'all'에서 같은 말이 두 번 나오면 하나로 친다. */
export const meaningParts = (w, need = 'all') => (need === 'one' ? [briefMeaning(w)]
  : meaningGroups(w, need).map((g) => (need === 'all' ? g[0].text : g.map((u) => u.text).join(', '))));

/** 쉼표 없이 띄어 쓴 답을 아는 말들로 끊는다. 모르는 말이 하나라도 남으면 null. '필요 없는'에서 '필요'만 맞는 일은 없어야 한다. */
function cut(words, find) {
  if (!words.length) return [];
  for (let i = words.length; i > 0; i--) {
    const now = find(words.slice(0, i).join(' '));
    const rest = now.length && cut(words.slice(i), find);
    if (rest) return [...now, ...rest];
  }
  return null;
}

/**
 * 우리말 뜻 채점.
 * @returns {{ok:boolean, slots:{text:string, done:boolean}[], wrong:string[]}} slots는 써야 하는 뜻들(meaningParts와 같은 순서), wrong은 틀리게 쓴 말
 */
export function gradeMeaning(w, input, need = 'all') {
  const groups = meaningGroups(w, need);
  const units = groups.flat();
  const found = new Set();
  const match = (text) => {
    const mine = koForms(text).filter(koStem);
    return units.filter((u) => u.forms.some((a) => mine.some((b) => koStem(a) === koStem(b) || mistyped(koBare(a), koBare(b)))));
  };
  const wrong = [];
  for (const text of splitTop(input)) {
    const words = text.split(/\s+/);
    const got = words.length > 8 ? match(text) : cut(words, match) || [];
    if (!got.length) wrong.push(text);
    got.forEach((u) => found.add(u));
  }
  const slots = groups.map((g) => {
    const hit = g.find((u) => found.has(u));
    return { text: hit ? hit.text : g.map((u) => u.text).join(', '), done: !!hit };
  });
  return { ok: !wrong.length && slots.every((s) => s.done), slots, wrong };
}
export const checkMeaning = (w, input) => gradeMeaning(w, input, 'one').ok;

/** 보기 수. 맞는 것이 하나면 네 개, 여럿이면 여섯 개부터 짝수로 늘린다. */
const optionCount = (right) => (right < 2 ? 4 : Math.max(6, Math.ceil((right + 3) / 2) * 2));

/** 뜻 고르기의 보기. 맞는 뜻을 모두 넣고, 헷갈릴 다른 단어의 뜻을 섞는다. */
export function makeParts(target, pool, need = 'all', random = Math.random) {
  if (need === 'one') return makeChoices(target, pool, 4, random).map((w) => ({ text: briefMeaning(w), right: w === target }));
  const right = meaningParts(target, need);
  const lower = (s) => s.toLowerCase();
  const related = new Set([target.word, ...target.syn.map((s) => s.w)].map(lower));
  const pos = new Set(target.senses.map((s) => s.pos));
  const stems = (text) => splitTop(text).flatMap(koForms).map(koStem);
  const used = new Set(right.flatMap(stems));
  const others = shuffle(pool, random)
    .filter((w) => w.id !== target.id && !related.has(lower(w.word)) && !w.syn.some((s) => lower(s.w) === lower(target.word)))
    .flatMap((w) => w.senses.map((s) => ({ texts: splitTop(s.ko), same: pos.has(s.pos) })))
    .map(({ texts, same }) => ({ text: need === 'each' ? texts.join(', ') : shuffle(texts, random)[0] || '', same }));
  others.sort((a, b) => b.same - a.same);
  const wrong = [];
  for (const { text } of others) {
    if (right.length + wrong.length >= optionCount(right.length)) break;
    const mine = stems(text);
    if (!mine.length || mine.some((x) => !x || used.has(x))) continue;
    mine.forEach((x) => used.add(x));
    wrong.push(text);
  }
  return shuffle([...right.map((text) => ({ text, right: true })), ...wrong.map((text) => ({ text, right: false }))], random);
}

// ── 유의어·반의어 ──

/** 한 번에 물어볼 묶음으로 나눈다. 시험지처럼 한 뜻의 유의어나 반의어만 묻고, 뜻 번호가 없는 것은 따로 모은다(sense가 null). */
export function relationsOf(w) {
  const { senses, loose } = bySense(w);
  return [...senses, { ...loose, pos: senses[0]?.pos }].flatMap((s) => ['syn', 'ant'].filter((side) => s[side].length)
    .map((side) => ({ side, sense: s.ko ? s : null, pos: s.pos, words: [...new Set(s[side].map((r) => r.w))] })));
}

/**
 * 유의어·반의어 고르기의 보기. 반대쪽 단어를 하나 섞어 유의어인지 반의어인지 가리게 한다.
 * 뜻이 통하는 단어는 오답으로 내지 않는다. 유의어가 하나라도 겹치는 단어는 그 단어의 유의어·반의어까지 뺀다.
 */
export function makeRelated(target, { side, words, pos }, pool, random = Math.random) {
  const lower = (s) => s.toLowerCase();
  const family = (w) => [w.word, ...w.syn.map((r) => r.w), ...w.ant.map((r) => r.w)].map(lower);
  const own = new Set(family(target));
  const used = new Set(own);
  for (const w of pool) { const all = family(w); if (all.some((x) => own.has(x))) all.forEach((x) => used.add(x)); }
  const mine = new Set(words.map(lower));
  const other = target[side === 'syn' ? 'ant' : 'syn'].filter((r) => !mine.has(lower(r.w)));
  const wrong = shuffle(other, random).slice(0, 1).map((r) => ({ text: r.w, note: side === 'syn' ? '반의어' : '유의어' }));
  const others = shuffle(pool, random).flatMap((w) => bySense(w).senses.flatMap((s, i) => [...(i ? [] : [w.word]), ...s.syn.map((r) => r.w)].map((text) => ({ text, note: splitTop(s.ko).slice(0, 2).join(', '), same: s.pos === pos }))));
  others.sort((a, b) => b.same - a.same);
  for (const { text, note } of others) {
    if (words.length + wrong.length >= optionCount(words.length)) break;
    if (used.has(lower(text))) continue;
    used.add(lower(text));
    wrong.push({ text, note });
  }
  return shuffle([...words.map((text) => ({ text, right: true })), ...wrong.map((x) => ({ ...x, right: false }))], random);
}

/** 유의어·반의어 쓰기 채점. 하나씩 써도, 쉼표나 띄어쓰기로 나눠 한꺼번에 써도 된다. 돌려주는 모양은 gradeMeaning과 같다. */
export function gradeWords(words, input) {
  const found = new Set();
  const wrong = [];
  for (const text of input.split(/[,;/]/).map((t) => t.trim()).filter(Boolean)) {
    const got = cut(text.split(/\s+/), (t) => words.filter((w) => checkSpelling(w, t)));
    if (got) got.forEach((w) => found.add(w)); else wrong.push(text);
  }
  const slots = words.map((w) => ({ text: w, done: found.has(w) }));
  return { ok: !wrong.length && slots.every((s) => s.done), slots, wrong };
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

/**
 * 예문 빈칸의 보기. 정답은 문장에 들어간 모양(form)이고, 오답도 같은 모양으로 바꿔서 모양만 보고 찍지 못하게 한다.
 * @param pos 이 예문에서 쓰인 품사
 */
export function makeBlanks(target, form, pos, pool, random = Math.random) {
  const shape = shapeOf(target.word, form);
  const fits = (w) => w.senses.some((s) => s.pos === pos);
  const same = makeChoices(target, pool.filter(fits), 4, random);
  const words = same.length === 4 ? same : makeChoices(target, pool, 4, random);
  return words.map((w) => ({ text: w === target ? form : fits(w) ? reshape(w.word, shape) : w.word, right: w === target, word: w }));
}

/** 테스트 출제 순서: random 랜덤, order 단어장 순서, star 북마크한 단어 먼저 */
export function pickQuestions(words, order, count, isStarred, random = Math.random) {
  const all = order === 'order' ? words
    : order === 'star' ? [...shuffle(words.filter(isStarred), random), ...shuffle(words.filter((w) => !isStarred(w)), random)]
      : shuffle(words, random);
  return all.slice(0, count || all.length);
}

/**
 * 테스트에 낼 문제를 정한다. 고른 유형이 고르게 나오게 하고, 그 단어로 낼 수 없는 유형은 건너뛴다.
 * @param fits (단어, 유형) → 낼 수 있는지. 어느 유형으로도 낼 수 없는 단어는 빠진다.
 * @returns [{w, kind}]
 */
export function dealQuestions(words, { order, count, types, fits, isStarred }, random = Math.random) {
  const left = pickQuestions(words.filter((w) => types.some((t) => fits(w, t))), order, 0, isStarred, random);
  const want = Math.min(count || Infinity, left.length);
  const out = [];
  if (order !== 'random') {
    let turn = 0;
    for (const w of left.slice(0, want)) {
      while (!fits(w, types[turn % types.length])) turn++;
      out.push({ w, kind: types[turn++ % types.length] });
    }
    return out;
  }
  // 유의어가 있는 단어가 몇 개뿐이어도 유의어 문제가 빠지지 않게, 낼 단어가 적은 유형부터 제 몫을 채운다.
  const able = (t) => left.filter((w) => fits(w, t));
  while (out.length < want) {
    const rare = types.map((kind) => ({ kind, n: able(kind).length })).sort((a, b) => a.n - b.n);
    rare.forEach(({ kind }, i) => {
      const share = Math.ceil((want - out.length) / (rare.length - i));
      for (const w of able(kind).slice(0, share)) { out.push({ w, kind }); left.splice(left.indexOf(w), 1); }
    });
  }
  return shuffle(out, random);
}

/**
 * 단어, 유반의어, 예문을 모두 섞어 낸다. 먼저 단어마다 한 문제씩 고르게 내고,
 * 더 낼 자리가 있으면 같은 단어의 아직 안 낸 문제로 다시 한 바퀴를 돈다.
 * @param itemsOf (단어, 과목) → 그 과목에서 낼 수 있는 문제들
 * @returns [{w, subject, item}]
 */
export function mixQuestions(words, { order, count, subjects, itemsOf, isStarred }, random = Math.random) {
  const left = new Map(words.map((w) => [w, Object.fromEntries(subjects.map((s) => [s, shuffle(itemsOf(w, s), random)]))]));
  const total = words.reduce((n, w) => n + subjects.reduce((m, s) => m + left.get(w)[s].length, 0), 0);
  const want = Math.min(count || Infinity, total);
  const out = [];
  while (out.length < want) {
    let round = dealQuestions(words, { order, count: want - out.length, types: subjects, fits: (w, s) => left.get(w)[s].length > 0, isStarred }, random);
    if (order === 'random') {
      // 방금 나온 단어는 답이 기억나므로 바퀴의 뒤쪽으로 보낸다.
      const recent = out.slice(-3).map((q) => q.w);
      round = [...round.filter((q) => !recent.includes(q.w)), ...round.filter((q) => recent.includes(q.w))];
    }
    out.push(...round.map(({ w, kind }) => ({ w, subject: kind, item: left.get(w)[kind].pop() })));
  }
  return out;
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
