// 단어 한 개의 모양과, 엑셀 칸 글자 ↔ 데이터 변환. 가져오기·내보내기·단어 고치기가 함께 쓴다.
//
// { id, word, group:'Day 03', level:0~3,
//   senses:[{ n:1, pos:'형', ko:'적극적인' }],
//   syn:[{ n:1, w:'assertive', note:'' }], ant:[...],
//   ex:[{ n:1, en, ko, src }],           // n은 몇 번째 뜻인지. 0이면 정해지지 않음
//   derived:'파생어 글', origin:'어원 글' }

export const clean = (v) => (v == null ? '' : String(v))
  .replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n')
  .replace(/[\u00a0\u3000]/g, ' ').replace(/[\u200b\ufeff]/g, '')
  .split('\n').map((s) => s.trim()).filter(Boolean).join('\n');

const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]/;
const EMPTY = /^(?:[-–—.]+|x|(?:해당\s*)?없음|n\/?a|none|null)$/i;
const lines = (text) => clean(text).split('\n').filter((s) => s && !EMPTY.test(s));

export const emptyWord = () => ({
  word: '', group: '', level: 0, senses: [], syn: [], ant: [], ex: [], derived: '', origin: '',
});

// ── 품사 ─────────────────────────────────────────────────

const POS = {
  명: ['ⓝ', 'n', 'noun', '명사', '명'],
  동: ['ⓥ', 'v', 'vt', 'vi', 'verb', '동사', '자동사', '타동사', '동'],
  형: ['ⓐ', 'a', 'adj', 'adjective', '형용사', '형'],
  부: ['ad', 'adv', 'adverb', '부사', '부'],
  전: ['prep', 'preposition', '전치사', '전'],
  접: ['conj', 'conjunction', '접속사', '접'],
  대: ['pron', 'pronoun', '대명사', '대'],
  감: ['int', 'interjection', '감탄사', '감'],
  숙: ['phr', 'phrase', 'idiom', 'phrasal verb', '숙어', '구', '구동사', '숙'],
};
const POS_OF = new Map(Object.entries(POS).flatMap(([k, names]) => names.map((n) => [n, k])));
const POS_OUT = { 명: 'ⓝ', 동: 'ⓥ', 형: 'ⓐ', 부: 'ad', 전: 'prep', 접: 'conj', 대: 'pron', 감: 'int', 숙: 'phr' };
/** 화면과 인쇄물에서 네모 안에 쓰는 품사 표기 */
export const POS_LABEL = { 명: 'N', 동: 'V', 형: 'a', 부: 'ad', 전: 'p', 접: 'c', 대: 'pron', 감: 'int', 숙: 's' };
const names = [...POS_OF.keys()].filter((n) => n.length > 1).sort((a, b) => b.length - a.length).join('|');
// 'ⓐ', '(형)', '[명사]', 'v.', '형용사', 그리고 'ad 사실상' 처럼 뒤에 한글이나 번호가 오는 약자
const POS_MARK = new RegExp(
  `^(?:([ⓝⓥⓐ])|[\\[(<【]\\s*(${names}|[nva명동형부전접대감숙])\\.?\\s*[\\])>】]|(${names}|[nva명동형부전접대감숙])\\.|(${names}|[nva])(?=\\s+[\\d가-힣(~\\[]))\\s*[:：]?\\s*`, 'i');

export const parsePos = (text) => clean(text).split(/[,/·&\n]|및/)
  .map((s) => POS_OF.get(s.replace(/[\s.()[\]]/g, '').toLowerCase())).filter(Boolean);
export const isPos = (text) => {
  const parts = clean(text).split(/[,/·&\n]|및/).filter((s) => s.trim());
  return parts.length > 0 && parsePos(text).length === parts.length;
};

// ── 번호 표시 [1] (1) ① 1. 1) ─────────────────────────────

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const NUM_MARK = new RegExp(`^(?:\\[(\\d{1,2})(?:\\s*[,·~-]\\s*\\d{1,2})*\\]|\\((\\d{1,2})\\)|([${CIRCLED}])|(\\d{1,2})[.)](?!\\d))\\s*`);
const BARE_NUM = /^(\d{1,2})\s+(?=\S)/;

function takeNumber(text, bare) {
  const m = NUM_MARK.exec(text) || (bare && BARE_NUM.exec(text));
  if (!m) return [0, text];
  const n = m[3] ? CIRCLED.indexOf(m[3]) + 1 : Number(m[1] || m[2] || m[4]);
  return [n, text.slice(m[0].length)];
}

const INLINE_NUM = new RegExp(`\\s+(?=\\[\\d{1,2}\\]\\s*\\S)|\\s*(?=[${CIRCLED}])`, 'g');
/** 번호가 붙은 줄들을 나눈다. 번호가 없는 줄은 바로 앞 번호를 따른다. */
function tagged(text, bare = false) {
  let n = 0;
  return lines(clean(text).replace(INLINE_NUM, '\n')).map((line) => {
    const [num, rest] = takeNumber(line, bare);
    if (num) n = num;
    return { n, text: rest.trim() };
  }).filter((t) => t.text && !EMPTY.test(t.text));
}

// ── 품사 및 뜻 ────────────────────────────────────────────

// '1 적극적인 2 공격적인' 처럼 한 줄에 이어 쓴 번호를 1, 2, 3 순서가 맞을 때만 나눈다.
function splitSequence(line) {
  const out = [];
  let [, rest] = [0, line];
  const [first] = takeNumber(line.replace(POS_MARK, ''), true);
  if (!first) return [line];
  for (let k = first + 1; ; k++) {
    const m = new RegExp(`[\\s,;/]+(?=${k}[.)]?\\s+[가-힣(\\[~])`).exec(rest);
    if (!m) break;
    out.push(rest.slice(0, m.index));
    rest = rest.slice(m.index + m[0].length);
  }
  return [...out, rest];
}

export function parseSenses(text, posText = '') {
  const posList = parsePos(posText);
  const pieces = lines(clean(text)
    .replace(INLINE_NUM, '\n')
    .replace(/[\s/,;]*(?=[ⓝⓥⓐ])/g, '\n')
    .replace(/(?<=\S)[\s/,;]+(?=(?:n|v|vt|vi|a|adj|ad|adv|prep|conj)\.\s*[가-힣(~])/gi, '\n'))
    .flatMap(splitSequence);
  const senses = [];
  let pos = '';
  let wantNumber = '';     // '①\nⓐ 적극적인' 처럼 번호와 품사가 나뉜 경우
  for (const piece of pieces) {
    let rest = piece, n = 0, m = POS_MARK.exec(rest);
    if (m) { pos = POS_OF.get((m[1] || m[2] || m[3] || m[4]).toLowerCase()); rest = rest.slice(m[0].length); }
    [n, rest] = takeNumber(rest, true);
    if (!m && (m = POS_MARK.exec(rest))) { pos = POS_OF.get((m[1] || m[2] || m[3] || m[4]).toLowerCase()); rest = rest.slice(m[0].length); }
    rest = rest.trim();
    n ||= wantNumber;
    if (!rest) { wantNumber = n; continue; }
    wantNumber = '';
    const prev = senses.at(-1);
    if (prev && !n && !m && /[,;(]$/.test(prev.ko)) { prev.ko += ` ${rest}`; continue; }
    senses.push({ n: n || 0, pos, ko: rest });
  }
  // 번호가 없거나 겹치면(품사마다 1부터 다시 시작) 차례대로 매긴다.
  const numbers = senses.map((s) => s.n);
  const usable = numbers.every(Boolean) && new Set(numbers).size === numbers.length;
  senses.forEach((s, i) => {
    if (!usable) s.n = i + 1;
    s.pos ||= (posList.length === senses.length ? posList[i] : posList[0]) || '';
  });
  return senses;
}

// ── 유의어·반의어 ─────────────────────────────────────────

/** 괄호 안의 쉼표는 건드리지 않고 나눈다. 'synthesis (종합, 통합)'은 한 개다. */
export function splitTop(text) {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if ('([（'.includes(c)) depth++;
    else if (')]）'.includes(c)) depth = Math.max(0, depth - 1);
    if (!depth && ',;/·、，'.includes(c)) out.push('');
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && !EMPTY.test(s));
}

const SIDE_MARK = /(유의어|동의어|유사어|비슷한말|반의어|반대말|반대어|(?<![a-z])(?:syn|ant)(?:onym)?s?(?=\s*[.:：)\]])|[유동반](?=\s*[:：)\]])|<->|[=≒≈↔⇔])/i;

/** '[1] assertive, pushing' 또는 '= hire ↔ fire' 를 읽는다. side는 표시가 없을 때의 기본값. */
export function parseRelated(text, side = 'syn') {
  const out = { syn: [], ant: [] };
  for (const { n, text: line } of tagged(text, true)) {
    let now = side;
    // 괄호로 묶은 정규식으로 나누면 홀수 번째 조각이 구분 표시다.
    line.split(SIDE_MARK).forEach((piece, i) => {
      if (i % 2) { now = /^(반|ant|↔|⇔|<->)/i.test(piece) ? 'ant' : 'syn'; return; }
      const [m, rest] = takeNumber(piece.replace(/^[\s.:：)\]]+|[\s([/]+$/g, ''), false);
      for (const item of splitTop(rest)) {
        const list = out[now], prev = list.at(-1);
        if (!LATIN.test(item)) {     // 'passive 수동적인, 소극적인'의 뒷부분
          if (prev) prev.note = [prev.note, item.replace(/^\(|\)$/g, '')].filter(Boolean).join(', ');
          continue;
        }
        const note = /^(.*?[A-Za-z.~)\]])\s*(?:[(（]([^()（）]*[가-힣][^()（）]*)[)）]|[:：-]?\s+([가-힣~].*))$/.exec(item);
        list.push({ n: m || n, w: note ? note[1].trim() : item, note: note ? (note[2] || note[3]).trim() : '' });
      }
    });
  }
  return out;
}

// ── 예문 ─────────────────────────────────────────────────

function takeSource(text) {
  const m = /^(.*[.!?…]["'’”)]*)\s*(?:\(([^()]*[A-Z][^()]*)\)|[—–-]\s*([A-Z][^!?]{2,60}))$/s.exec(text);
  if (!m || HANGUL.test(m[2] || m[3])) return { en: text, src: '' };
  return { en: m[1].trim(), src: (m[2] || m[3]).trim() };
}

export function parseExamples(enText, koText, srcText = '') {
  const en = [];
  for (const t of tagged(enText)) {
    const prev = en.at(-1);
    // 한 문장이 칸 너비 때문에 두 줄로 끊긴 경우
    if (prev && /^[a-z]/.test(t.text) && !/[.!?]["'’”)]*$/.test(prev.text)) prev.text += ` ${t.text}`;
    // 'I run. / 나는 달린다.'처럼 해석이 같은 칸에 있는 경우
    else if (prev && HANGUL.test(t.text) && !LATIN.test(t.text[0])) prev.ko = [prev.ko, t.text].filter(Boolean).join(' ');
    else en.push(t);
  }
  const ko = tagged(koText);
  const src = lines(srcText);
  const used = new Set();
  return en.map((e, i) => {
    // 개수가 같으면 순서대로, 다르면 같은 번호끼리 짝짓는다.
    let k = ko.length === en.length ? i : ko.findIndex((x, j) => !used.has(j) && x.n === e.n);
    if (k >= 0) used.add(k);
    const got = takeSource(e.text);
    return { n: e.n || ko[k]?.n || 0, en: got.en, ko: (ko[k]?.text || e.ko || '').replace(/^\?$/, ''), src: got.src || src[i] || '' };
  });
}

export function parseLevel(text) {
  const t = clean(text);
  const stars = (t.match(/[★⭐*]/g) || []).length;
  if (stars) return Math.min(3, stars);
  if (/^(상|high|높음)$/i.test(t)) return 3;
  if (/^(중|medium|mid|보통)$/i.test(t)) return 2;
  if (/^(하|low|낮음)$/i.test(t)) return 1;
  return /^\d$/.test(t) ? Math.min(3, Number(t)) : 0;
}

// ── 칸 글자로 되돌리기 (내보내기·고치기) ─────────────────────

const tag = (w, n) => (w.senses.length > 1 && n ? `[${n}] ` : '');

export function formatSenses(w) {
  let pos = '';
  return w.senses.map((s) => {
    const mark = s.pos && s.pos !== pos ? `${POS_OUT[s.pos]} ` : '';
    pos = s.pos || pos;
    return `${mark}${w.senses.length > 1 ? `${s.n} ` : ''}${s.ko}`;
  }).join('\n');
}
export function formatRelated(w, side) {
  const groups = new Map();
  for (const r of w[side]) groups.set(r.n, [...(groups.get(r.n) || []), r.note ? `${r.w} (${r.note})` : r.w]);
  return [...groups].map(([n, items]) => tag(w, n) + items.join(', ')).join('\n');
}
export const formatExamples = (w) => w.ex.map((e) => tag(w, e.n) + e.en + (e.src ? ` (${e.src})` : '')).join('\n');
export const formatExamplesKo = (w) => (w.ex.some((e) => e.ko) ? w.ex.map((e) => tag(w, e.n) + (e.ko || '?')).join('\n') : '');
export const formatLevel = (n) => (n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '');

// ── 화면에서 쓰는 모양 ─────────────────────────────────────

export const relText = (list) => list.map((r) => (r.note ? `${r.w} (${r.note})` : r.w)).join(', ');

/** 뜻마다 그 뜻의 유의어·반의어·예문을 묶는다. 번호가 없거나 안 맞는 것은 loose에 모은다. */
export function bySense(w) {
  const only = w.senses.length === 1;
  const known = new Set(w.senses.map((s) => s.n));
  const pick = (list, n) => list.filter((x) => only || x.n === n);
  const rest = (list) => (only ? [] : list.filter((x) => !known.has(x.n)));
  return {
    senses: w.senses.map((s) => ({ ...s, syn: pick(w.syn, s.n), ant: pick(w.ant, s.n), ex: pick(w.ex, s.n) })),
    loose: { syn: rest(w.syn), ant: rest(w.ant), ex: rest(w.ex) },
  };
}

/** 객관식 보기처럼 짧게 보여줄 뜻: 뜻마다 앞의 두 표현, 최대 세 뜻. */
export const briefMeaning = (w) => w.senses.slice(0, 3)
  .map((s) => splitTop(s.ko).slice(0, 2).join(', ')).join(' / ');

// ── 찾기 ─────────────────────────────────────────────────

const plain = (s) => (s || '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
/** 잘 맞는 순서: 같은 단어, 그 말로 시작하는 단어, 들어 있는 단어, 뜻, 유의어·반의어. related는 찾은 유의어·반의어 */
export function findWords(decks, text) {
  const q = plain(text);
  const found = [];
  if (q) for (const d of decks) for (const w of d.words) {
    const word = plain(w.word);
    const related = [...w.syn, ...w.ant].find((r) => plain(r.w).includes(q) || plain(r.note).includes(q));
    const rank = word === q ? 0 : word.startsWith(q) ? 1 : word.includes(q) ? 2 : w.senses.some((s) => plain(s.ko).includes(q)) ? 3 : related ? 4 : -1;
    if (rank >= 0) found.push({ rank, d, w, related: rank === 4 ? related.w : '' });
  }
  return found.sort((a, b) => a.rank - b.rank || (a.rank < 3 ? a.w.word.length - b.w.word.length : 0));
}
