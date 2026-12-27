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
