// 단어장 안에서 공부할 범위(Day). 기기마다 단어장별로 기억한다.
const KEY = 'wordcard:scope';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export const groupsOf = (d) => [...new Set(d.words.map((w) => w.group).filter(Boolean))];
export function scopeOf(d) {
  const g = read()[d.id];
  return g && groupsOf(d).includes(g) ? g : '';
}
export const setScope = (d, group) => localStorage.setItem(KEY, JSON.stringify({ ...read(), [d.id]: group || undefined }));
export const scopedWords = (d) => { const g = scopeOf(d); return g ? d.words.filter((w) => w.group === g) : d.words; };

/** 이어진 범위는 처음과 끝만 쓴다: Day 03, Day 04, Day 05 → Day 03-05 */
export function shortRange(picked, all) {
  const at = all.indexOf(picked[0]);
  if (picked.length < 2 || picked.some((g, i) => all[at + i] !== g)) return picked.join(', ');
  const prefix = /^\D*/.exec(picked[0])[0];
  const last = picked.at(-1);
  return `${picked[0]}-${prefix && last.startsWith(prefix) ? last.slice(prefix.length) : last}`;
}

/** 글을 낱말과 숫자로 나눈다. 03은 3으로 보고, 되풀이되는 이름은 뺀다: 'DAY 03 ~ DAY 04' → day 3 4 */
function parts(text) {
  let name = '';
  return (text.toLowerCase().match(/\d+|[a-z]+|[^\P{L}a-z]+/gu) || []).filter((t) => /\d/.test(t) || (t !== name && (name = t))).map((t) => (/\d/.test(t) ? Number(t) : t));
}
/** 제목에 이 범위가 이미 적혀 있는지. 'Day3-4'는 Day 03-04를 말하지만 Day 03만 말하지는 않는다. */
export function saysRange(title, range) {
  const all = parts(title);
  const has = (want) => want.length > 0 && all.some((_, i) => want.every((t, k) => all[i + k] === t)
    && !(typeof want.at(-1) === 'number' && typeof all[i + want.length] === 'number') && !(typeof want[0] === 'number' && typeof all[i - 1] === 'number'));
  const want = parts(range);
  const numbers = want.filter((t) => typeof t === 'number');
  return has(want) || (numbers.length > 1 && has(numbers));   // 이름 없이 '3-4'라고만 쓴 제목도 있다
}

/**
 * 제목을 보통 글과 범위로 나눈다: 'Word Master Day3-4 시험' → ['Word Master ', 'Day3-4', ' 시험']. 홀수 번째가 범위다.
 * @param groups 이 단어장의 범위 이름들. Day가 아니라 Unit 같은 이름을 쓰면 그것도 찾는다.
 */
export function splitRange(title, groups = []) {
  const names = [...new Set(['day', ...groups.map((g) => /^([a-z]+)\s*\d/i.exec(g)?.[1].toLowerCase()).filter(Boolean)])].join('|');
  return title.split(new RegExp(`((?<![a-z])(?:${names})\\s*\\d+(?:\\s*[-~–,&]\\s*(?:(?:${names})\\s*)?\\d+)*)`, 'gi'));
}

/** 다음에 열 단어장 화면에서 찾아갈 단어(word)와, 단어를 고친 뒤 돌아갈 곳(back) */
export const goal = { word: '', back: '' };

// ── 3단계 학습 구간 ──
const SIZE = 'wordcard:section';
export const DEFAULT_SIZE = 10;
/** 한 구간의 단어 수. 0이면 나누지 않는다. */
export function sectionSize() {
  const v = localStorage.getItem(SIZE);
  return v === null || !/^\d+$/.test(v) ? DEFAULT_SIZE : Number(v);
}
export const setSectionSize = (n) => localStorage.setItem(SIZE, String(n));

/** 화면에 쓰는 구간 이름. 몇 번부터 몇 번인지 대신 몇 번째 구간인지로 부른다. */
export const sectionName = (no) => `구간${no}`;

/** 앞에서부터 size개씩 나눈다. */
export function sections(words, size) {
  if (!size || words.length <= size) return [{ from: 1, to: words.length, words }];
  const out = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size));
  let from = 1;
  return out.map((list) => { const s = { from, to: from + list.length - 1, words: list }; from += list.length; return s; });
}
