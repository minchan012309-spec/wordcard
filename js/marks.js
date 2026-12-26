// 단어장 글자 일부에 칠한 형광펜·글자색·밑줄. 화면과 무관한 순수 함수만 둔다.
//
// 표시 하나 = { f: 칸, s: 시작 위치, t: 칠한 글자, c: 모양 }
//   칸  : word, ko1(뜻 1), syn1, ant1, en0(첫 예문), ex0(첫 해석), derived, origin
//   모양: 첫 글자가 종류. h=형광펜, c=글자색, u=밑줄. 종류가 다르면 한 글자에 겹칠 수 있다.
import { bySense, relText } from './word.js';

export const STYLES = [
  ['hy', '노란 형광펜'], ['hg', '초록 형광펜'], ['hp', '분홍 형광펜'], ['hb', '파란 형광펜'],
  ['cr', '빨간 글자'], ['cb', '파란 글자'], ['cg', '초록 글자'], ['u', '밑줄'],
];

/** 칠할 수 있는 칸과 그 칸에 보이는 글자 */
export function fieldsOf(w) {
  const { senses, loose } = bySense(w);
  const out = { word: w.word, derived: w.derived, origin: w.origin };
  for (const g of [...senses, { n: 0, ...loose }]) {
    if (g.ko) out[`ko${g.n}`] = g.ko;
    if (g.syn.length) out[`syn${g.n}`] = relText(g.syn);
    if (g.ant.length) out[`ant${g.n}`] = relText(g.ant);
  }
  w.ex.forEach((e, i) => { out[`en${i}`] = e.en; if (e.ko) out[`ex${i}`] = e.ko; });
  return out;
}

/** 표시의 지금 위치. 단어를 고쳐서 글자가 밀렸으면 가장 가까운 같은 글자를 찾고, 없으면 null. */
export function locate(text, mark) {
  let best = -1;
  for (let i = text.indexOf(mark.t); i >= 0; i = text.indexOf(mark.t, i + 1)) {
    if (best < 0 || Math.abs(i - mark.s) < Math.abs(best - mark.s)) best = i;
  }
  return best < 0 ? null : [best, best + mark.t.length];
}

const spans = (marks, field, text) => marks.filter((m) => m.f === field)
  .map((m) => ({ c: m.c, at: locate(text, m) })).filter((m) => m.at).map(({ c, at }) => ({ c, s: at[0], e: at[1] }));

/**
 * text의 start~end를 style로 칠한다. 같은 종류가 이미 있으면 바꾸고, 똑같이 칠해져 있으면 벗긴다.
 * style이 없으면 그 자리의 표시를 모두 지운다.
 */
export function applyMark(marks, field, text, start, end, style) {
  const now = spans(marks, field, text);
  const erase = !style || covered(now.filter((m) => m.c === style), start, end);
  const next = [];
  for (const m of now) {
    if (style && m.c[0] !== style[0]) { next.push(m); continue; }
    if (m.s < start) next.push({ ...m, e: Math.min(m.e, start) });
    if (m.e > end) next.push({ ...m, s: Math.max(m.s, end) });
  }
  if (!erase) next.push({ c: style, s: start, e: end });
  // 맞닿은 같은 모양은 하나로 합친다.
  next.sort((a, b) => (a.c < b.c ? -1 : a.c > b.c ? 1 : a.s - b.s));
  const joined = [];
  for (const m of next) {
    const last = joined.at(-1);
    if (last && last.c === m.c && last.e >= m.s) last.e = Math.max(last.e, m.e); else joined.push({ ...m });
  }
  return [...marks.filter((m) => m.f !== field), ...joined.map((m) => ({ f: field, s: m.s, t: text.slice(m.s, m.e), c: m.c }))];
}

function covered(list, start, end) {
  let at = start;
  for (const m of list.sort((a, b) => a.s - b.s)) if (m.s <= at && m.e > at) at = m.e;
  return at >= end;
}

/** text의 from~to를 같은 모양끼리 자른 조각 [{ text, styles }] */
export function pieces(text, marks, field, from = 0, to = text.length) {
  const list = spans(marks, field, text);
  const cuts = [...new Set([from, to, ...list.flatMap((m) => [m.s, m.e])])].filter((n) => n >= from && n <= to).sort((a, b) => a - b);
  return cuts.slice(1).map((end, i) => ({
    text: text.slice(cuts[i], end),
    styles: list.filter((m) => m.s <= cuts[i] && m.e >= end).map((m) => m.c),
  }));
}

/** 단어를 고친 뒤, 줄 순서가 바뀐 칸의 표시를 같은 내용의 칸으로 옮긴다. 사라진 글자의 표시는 버린다. */
export function moveMarks(marks, before, after) {
  const old = fieldsOf(before), now = fieldsOf(after);
  return marks.flatMap((m) => {
    if (!old[m.f]) return [];
    const kind = m.f.replace(/\d+$/, '');
    const f = now[m.f] === old[m.f] ? m.f
      : Object.keys(now).find((k) => k.replace(/\d+$/, '') === kind && now[k] === old[m.f]) || m.f;
    const at = now[f] && locate(now[f], m);
    return at ? [{ ...m, f, s: at[0] }] : [];
  });
}
