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

// ── 3단계 학습 구간 ──
const SIZE = 'wordcard:section';
export const DEFAULT_SIZE = 10;
/** 한 구간의 단어 수. 0이면 나누지 않는다. */
export function sectionSize() {
  const v = localStorage.getItem(SIZE);
  return v === null || !/^\d+$/.test(v) ? DEFAULT_SIZE : Number(v);
}
export const setSectionSize = (n) => localStorage.setItem(SIZE, String(n));

/** 앞에서부터 size개씩 나눈다. 나머지가 아주 적으면(1/3 이하) 마지막 구간에 합친다. */
export function sections(words, size) {
  if (!size || words.length <= size) return [{ from: 1, to: words.length, words }];
  const out = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size));
  if (out.length > 1 && out.at(-1).length <= size / 3) out.push([...out.splice(-2, 1)[0], ...out.pop()]);
  let from = 1;
  return out.map((list) => { const s = { from, to: from + list.length - 1, words: list }; from += list.length; return s; });
}
