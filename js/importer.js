// 붙여넣은 글이나 엑셀 시트를 단어 목록으로 바꾼다. 순수 함수만 둔다.
import { irregularForms } from './inflect.js';
import { clean, emptyWord, isPos, parsePos, parseSenses, parseRelated, parseExamples, parseLevel } from './word.js';

/** 양식·내보내기·AI 프롬프트가 모두 이 열 이름과 순서를 쓴다. */
export const TEMPLATE_COLUMNS = ['Day', '중요도', '단어', '품사 및 뜻', '유의어 (=)', '반의어 (↔)', '영어 예문', '한글 해석', '파생어·참고어', '어원'];

export const FIELDS = [
  ['word', '단어 (표제어)'],
  ['meaning', '뜻 (품사 포함 가능)'],
  ['pos', '품사'],
  ['syn', '유의어'],
  ['ant', '반의어'],
  ['rel', '유·반의어가 한 칸에'],
  ['relWord', '관련 단어 (한 줄에 하나)'],
  ['relKind', '관계 (유의어인지 반의어인지)'],
  ['ex', '예문'],
  ['exKo', '예문 해석'],
  ['src', '예문 출처'],
  ['level', '중요도'],
  ['group', 'Day·단원'],
  ['sense', '뜻 번호'],
  ['derived', '파생어·참고어'],
  ['origin', '어원'],
  ['no', '번호 (저장 안 함)'],
  ['pron', '발음기호 (저장 안 함)'],
];

// 위에 있는 규칙이 먼저 적용된다. 제목은 소문자로 바꾸고 기호·숫자·공백을 뺀 뒤 비교한다.
const HEADER_RULES = [
  ['meaning', /^(뜻|의미).*비고/],
  ['skip', /영영|영어뜻|정의|englishdefinition|englishmeaning|비고|메모|체크|check|remark|^notes?$/],
  ['rel', /유반의|(유의|동의).*(반의|반대)|syn.*ant/],
  ['exKo', /(예문|예시|문장|example|sentence|문장).*(해석|뜻|번역|한글|한국어|우리말|korean|mean|trans)|(한글|한국어|우리말|korean).*(해석|번역|예문|translation|sentence)|^(해석|번역|translation|문장해석)$/],
  ['src', /출처|^(source|author|저자)$/],
  ['ex', /예문|예시|문장|example|sentence/],
  ['sense', /^(의미|뜻|sense)(번호|no|num|number)$/],
  ['derived', /파생|참고어|관련어|관련단어|derivat|wordfamily|related/],
  ['origin', /어원|etymolog|origin/],
  ['pron', /발음|pronunciation|^ipa$|phonetic/],
  ['syn', /유의|동의|유사어|비슷|synonym|^syn$/],
  ['ant', /반의|반대|antonym|^ant$/],
  ['level', /중요|빈도|난이도|level|importance|frequency|별점/],
  ['meaning', /뜻|의미|해석|우리말|한글|한국어|meaning|definition|korean/],
  ['pos', /품사|partofspeech|^pos$/],
  ['group', /^(day|days|단원|unit|lesson|chapter|과|회차|챕터|일차|범위)$/],
  ['no', /^(no|num|number|번호|순번|연번|단어번호|id)$/],
  ['word', /표제어|단어|어휘|숙어|영어|스펠|headword|word|vocab|english|expression/],
];

const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]/;
// 유의어·반의어를 한 줄에 하나씩 적은 표에서 쓰는 말
const REL_KIND = /^(유의어|동의어|유사어|반의어|반대어|반대말|비교어|참고어|파생어|syn(onym)?s?|ant(onym)?s?|cf)(?![a-z]).{0,8}$/i;
const REL_SIDE = [['ant', /^(반|ant)/i], ['syn', /^(유|동의|syn)/i]];
const SENSE_TAG = /^(?:(\d{1,2})\s*번(?:째)?\s*뜻|대표\s*뜻)\s*(?:\(([^)]*)\))?$/;
const blank = (row) => !row.some((c) => clean(c));

// ── 글자 → 표 ─────────────────────────────────────────────

/** 엑셀에서 복사한 표, CSV, AI가 답한 | 표, 'abandon - 버리다' 목록을 모두 받는다. */
export function parseTable(text) {
  const src = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/^```.*$/gm, '');
  const markdown = parseMarkdownTable(src);
  if (markdown) return markdown;
  if (src.includes('\t')) return parseSeparated(src, '\t');
  const all = src.split('\n').map((l) => l.trim()).filter(Boolean);
  const pairs = all.map((l) => /^(?:\d+[.)]\s*|[-*•]\s+)?([A-Za-z][^가-힣:=]*?)\s*(?:\s[-–—]\s|[:=])\s*(.*[가-힣].*)$/.exec(l)).filter(Boolean);
  if (pairs.length && pairs.length >= all.length * 0.7) return pairs.map((m) => [m[1], m[2]]);
  return parseSeparated(src, ',');
}

function parseSeparated(src, sep) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '' && closesQuote(src, i, sep)) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// 엑셀이 감싼 따옴표는 칸 끝에서 닫힌다. "Hello," he said 같은 본문 따옴표와 구분한다.
function closesQuote(src, start, sep) {
  for (let i = start + 1; i < src.length; i++) {
    if (src[i] !== '"') continue;
    if (src[i + 1] === '"') { i++; continue; }
    return i + 1 === src.length || src[i + 1] === sep || src[i + 1] === '\n';
  }
  return false;
}

function parseMarkdownTable(src) {
  const rule = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/;
  const all = src.split('\n').map((l) => l.trim());
  if (!all.some((l) => rule.test(l))) return null;
  return all.filter((l) => l.includes('|') && !rule.test(l))
    .map((l) => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/)
      .map((c) => c.replace(/\\\|/g, '|').replace(/\*\*/g, '').trim()));
}

// ── 어느 열이 무엇인지 ─────────────────────────────────────

function headerField(cell) {
  const raw = clean(cell);
  if (!raw || raw.length > 40) return '';
  const key = raw.toLowerCase().replace(/[^a-z가-힣]+/g, '');
  const hit = HEADER_RULES.find(([, re]) => re.test(key));
  return hit ? hit[0] : '';
}

/** @returns {{header:number, columns:string[]}} header는 제목 줄 번호(없으면 -1) */
export function detectColumns(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const found = Array.from({ length: width }, (_, c) => headerField(rows[i][c]));
    const kinds = new Set(found.filter((f) => f && f !== 'skip'));
    if (!kinds.has('word') || kinds.size < 2) continue;
    const columns = found.map((f) => (f === 'skip' ? '' : f));
    const body = rows.slice(i + 1);
    columns.forEach((f, c) => {
      if (f !== 'meaning') return;
      // '의미'라는 제목 아래 1, 2, - 만 있으면 뜻이 아니라 뜻 번호다.
      const cells = body.map((r) => clean(r[c])).filter(Boolean);
      if (cells.length && cells.every((s) => /^(\d{1,2}|-)$/.test(s))) columns[c] = 'sense';
    });
    findRelations(columns, body);
    // 뜻 열이 따로 없으면 '해석' 열이 뜻이다.
    if (!columns.includes('meaning') && !columns.includes('ex') && columns.includes('exKo')) {
      columns[columns.indexOf('exKo')] = 'meaning';
    }
    return { header: i, columns };
  }
  return { header: -1, columns: guessByContent(rows, width) };
}

// '기준 단어 | 관계 | 관련 단어'처럼 관계 하나가 한 줄인 표인지 칸 내용으로 알아본다.
function findRelations(columns, body) {
  const most = (c, test) => {
    const cells = body.map((r) => clean(r[c])).filter(Boolean);
    return cells.length > 0 && cells.filter(test).length >= cells.length * 0.8;
  };
  const first = columns.indexOf('word');
  const kind = columns.findIndex((f, c) => c !== first && most(c, (s) => REL_KIND.test(s)));
  if (kind < 0) return;
  const other = columns.findIndex((f, c) => c !== kind && c !== first
    && ['derived', 'rel', 'syn', 'word', ''].includes(f) && most(c, (s) => LATIN.test(s) && !HANGUL.test(s)));
  if (other < 0) return;
  columns[kind] = 'relKind';
  columns[other] = 'relWord';
  if (!columns.includes('ex')) columns.forEach((f, c) => { if (f === 'src') columns[c] = ''; });
}

// 제목 줄이 없을 때: 글자 종류와 길이로 추측한다.
function guessByContent(rows, width) {
  const columns = Array(width).fill('');
  const used = new Set();
  const take = (c, field) => { if (!used.has(field)) { columns[c] = field; used.add(field); } };
  for (let c = 0; c < width; c++) {
    const cells = rows.map((r) => clean(r[c])).filter(Boolean);
    if (!cells.length) continue;
    const most = (test) => cells.filter(test).length / cells.length > 0.5;
    const spaces = cells.reduce((n, s) => n + s.split(/\s+/).length, 0) / cells.length;
    if (most((s) => /^\d+$/.test(s))) take(c, 'no');
    else if (most((s) => /^(day|unit|lesson|chapter)\s*\d+$/i.test(s))) take(c, 'group');
    else if (most((s) => /^[★☆⭐]+$/.test(s))) take(c, 'level');
    else if (most((s) => /^[[/].*[\]/]$/.test(s))) take(c, 'pron');
    else if (most(isPos)) take(c, 'pos');
    else if (most((s) => HANGUL.test(s))) take(c, used.has('ex') ? 'exKo' : 'meaning');
    else if (most((s) => LATIN.test(s))) {
      if (!used.has('word')) take(c, 'word');
      else if (spaces >= 4) take(c, 'ex');
      else take(c, used.has('syn') ? 'ant' : 'syn');
    }
  }
  return columns;
}

// ── 엑셀 시트 고르기 ───────────────────────────────────────

const GUIDE_SHEET = /예시|안내|방법|설명|사용법|example|guide|readme|instruction/i;

/**
 * 시트 여러 개 중 단어장으로 쓸 것을 고른다.
 * 같은 단어를 다르게 정리한 시트(예문별·유반의어 목록 등)는 겹치므로 하나만 쓰고,
 * Day별로 시트를 나눠 단어가 겹치지 않으면 이어 붙인다.
 * @param sheets [{ name, rows }]
 * @returns [{ name, rows, map, count }] 쓸 만한 순서. 첫 번째가 추천.
 */
export function chooseSheets(sheets) {
  const usable = sheets.map(({ name, rows }) => {
    const body = rows.filter((r) => !blank(r));
    const map = detectColumns(body);
    const words = buildWords(body, map).words;
    return { name, rows: body, map, words, guide: GUIDE_SHEET.test(name) };
  }).filter((s) => s.words.length && s.map.columns.includes('meaning'));
  const pool = usable.filter((s) => !s.guide);
  // 관계만 적은 시트는 단어장을 보충하는 표라서 뒤로 보낸다.
  const richness = (s) => new Set(s.map.columns.filter(Boolean)).size + (s.map.header >= 0 ? 100 : 0) - (s.map.columns.includes('relKind') ? 50 : 0);
  pool.sort((a, b) => richness(b) - richness(a));
  const keys = (s) => s.words.map((w) => w.word.toLowerCase());

  const best = pool[0];
  if (best) {
    const seen = new Set(keys(best));
    const layout = best.map.columns.join();
    const parts = pool.filter((s) => {
      if (s === best) return true;
      const mine = keys(s);
      if (s.map.columns.join() !== layout || s.map.header < 0 || mine.some((k) => seen.has(k))) return false;
      mine.forEach((k) => seen.add(k));
      return true;
    });
    if (parts.length > 1) {
      parts.sort((a, b) => usable.indexOf(a) - usable.indexOf(b));
      const [head] = parts;
      // Day 열이 없으면 시트 이름을 Day로 쓴다.
      const named = !head.map.columns.includes('group');
      const body = parts.flatMap((s) => s.rows.slice(s.map.header + 1).map((r) => {
        const row = Array.from({ length: head.map.columns.length }, (_, i) => r[i] ?? '');
        return named ? [...row, s.name] : row;
      }));
      const title = Array.from({ length: head.map.columns.length }, (_, i) => head.rows[head.map.header][i] ?? '');
      const rows = [named ? [...title, 'Day'] : title, ...body];
      const map = { header: 0, columns: named ? [...head.map.columns, 'group'] : head.map.columns };
      pool.splice(0, 0, { name: parts.map((s) => s.name).join(' + '), rows, map, words: buildWords(rows, map).words });
    }
  }
  return pool.map((s) => ({ name: s.name, rows: s.rows, map: s.map, words: s.words, count: s.words.length }));
}

/** 비어 있는 뜻을 같은 파일의 다른 시트에서 찾아 채운다. */
export function fillMissing(words, others) {
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  for (const w of words) {
    const twins = others.filter((o) => same(o.word, w.word));
    if (!w.senses.length) w.senses = (twins.find((o) => o.senses.length)?.senses || []).map((s) => ({ ...s }));
    // 파생어는 다른 시트의 파생어 칸에 'metaphorical ⓐ 비유적인'처럼 품사가 적혀 있다.
    if (w.senses.length === 1 && !w.senses[0].pos) {
      const re = new RegExp(`(?<![A-Za-z])${escapeRe(w.word)}\\s+(\\S+)`, 'i');
      w.senses[0].pos = others.map((o) => parsePos(re.exec(`${o.derived}\n${o.origin}`)?.[1] || '')[0]).find(Boolean) || '';
    }
    for (const f of ['syn', 'ant']) {
      for (const x of w[f]) x.note ||= twins.flatMap((o) => o[f]).find((y) => y.note && same(y.w, x.w))?.note || '';
    }
  }
  return words;
}

// ── 표 → 단어 ─────────────────────────────────────────────

const GROUP_ROW = /^(?:(?:day|unit|lesson|chapter)\s*\d+.*|\d+\s*(?:일차|과|단원|회차)|.*단원)$/i;

/** @returns {{words:object[], skipped:string[]}} skipped는 단어가 아니라고 보고 뺀 줄 */
export function buildWords(rows, { header, columns }) {
  const words = [], skipped = [];
  const headerKey = header >= 0 ? rows[header].map(clean).join('|') : null;
  const relations = columns.includes('relKind') && columns.includes('relWord');
  let group = '', prevNo = '', prev = null;
  for (const row of rows.slice(header + 1)) {
    if (blank(row) || row.map(clean).join('|') === headerKey) continue;
    const filled = row.map(clean).filter(Boolean);
    if (new Set(filled).size === 1 && GROUP_ROW.test(filled[0])) { group = filled[0]; continue; }

    const got = Object.fromEntries(FIELDS.map(([f]) => [f, []]));
    // 예문1·해석1·예문2·해석2처럼 같은 항목이 여러 열이면 순서대로 모은다.
    columns.forEach((f, c) => { if (f && clean(row[c])) got[f].push(clean(row[c])); });
    const join = (f) => got[f].join('\n');
    if (got.group.length) group = got.group[0];

    const part = { ...emptyWord(), group, level: parseLevel(join('level')) };
    const no = got.no[0] || '';
    part.word = got.word.join(' ').replace(/\s+/g, ' ').trim();
    // 'vital [váitl]'처럼 단어 칸에 붙은 발음기호는 떼어 낸다.
    const pron = /^(.*[A-Za-z.)])\s*(\[[^\]]*[^\x00-\x7f][^\]]*\]|\/[^/]*[^\x00-\x7f][^/]*\/)$/.exec(part.word);
    if (pron) part.word = pron[1];
    part.word = part.word.replace(/^\d+[.)]\s*/, '');
    if (relations) readRelation(part, row, columns, got);
    else part.senses = parseSenses(join('meaning'), join('pos'));
    for (const [field, side] of [['syn', 'syn'], ['ant', 'ant'], ['rel', 'syn']]) {
      const r = parseRelated(join(field), side);
      part.syn.push(...r.syn);
      part.ant.push(...r.ant);
    }
    part.ex = parseExamples(join('ex'), join('exKo'), join('src'));
    part.derived ||= join('derived');
    part.origin = join('origin');
    const senseNo = Number(got.sense[0]) || 0;

    // 관계 표에서는 같은 단어가 떨어져서 다시 나와도 한 단어다.
    const seen = relations && part.word && words.find((w) => w.word.toLowerCase() === part.word.toLowerCase());
    if (seen) { mergeRow(seen, part, true); prev = seen; continue; }
    const again = prev && part.word && part.word.toLowerCase() === prev.word.toLowerCase()
      && (!no || !prevNo || no === prevNo);
    // 단어 칸이 비었거나(병합된 칸) 같은 단어가 이어지면(뜻·예문마다 한 줄) 앞 단어에 합친다.
    if (prev && (!part.word || again)) mergeRow(prev, part);
    else if (LATIN.test(part.word)) {
      if (senseNo) retag(part, part.senses[0]?.n || 1);
      words.push(part);
      prev = part;
      prevNo = no;
    } else skipped.push(filled.join(' ').slice(0, 60));
  }
  // 유의어가 없는 뜻은 관계 표에 안 나온다. 1, 2, 4처럼 빈 번호가 생기지 않게 다시 매긴다.
  if (relations) {
    for (const w of words) {
      w.senses.sort((a, b) => a.n - b.n);
      const now = new Map(w.senses.map((s, i) => [s.n, i + 1]));
      w.senses.forEach((s, i) => { s.n = i + 1; });
      for (const x of [...w.syn, ...w.ant]) x.n = now.get(x.n) || 0;
    }
  }
  return { words, skipped };
}

// 관계 표의 한 줄. 관련 단어 왼쪽의 뜻은 표제어의 뜻, 오른쪽의 뜻은 관련 단어의 뜻이다.
// 왼쪽에 '1번 뜻 (ⓐ)'처럼 번호만 있으면 오른쪽에 적힌 것이 표제어의 그 뜻이다.
function readRelation(part, row, columns, got) {
  const at = columns.indexOf('relWord');
  const cells = (from, to) => columns.slice(from, to).map((f, i) => (f === 'meaning' ? clean(row[from + i]) : ''))
    .filter((s) => s && !/^[-–—]$/.test(s));
  let left = cells(0, at), right = cells(at + 1), pos = got.pos.join('\n');
  const tag = left.map((s) => SENSE_TAG.exec(s)).find(Boolean);
  const about = /\s*\([^()]*(?:유의|반의|표기)[^()]*\)$/;
  // '부재 (반의)'처럼 관련 단어의 뜻이라고 적어 둔 것은 표제어의 뜻이 아니다.
  if (tag) { pos ||= tag[2] || ''; if (!right.some((s) => about.test(s))) { left = right; right = []; } else left = []; }
  part.senses = parseSenses(left.join('\n'), pos);
  const number = tag ? Number(tag[1]) || 1 : 1;
  if (tag && part.senses.length === 1) part.senses[0].n = number;
  // '글자 그대로의 (metaphorical의 반의어)'에서 설명을 떼고, 뜻이 아닌 설명만 있으면 버린다.
  const note = right.join(' ').replace(about, '');
  const meaning = /의\s*(유의어|반의어)$|표기/.test(note) || left.includes(note) ? '' : note;
  const word = got.relWord.join(' ');
  const side = REL_SIDE.find(([, re]) => re.test(got.relKind[0] || ''))?.[0];
  if (!word) return;
  if (!side) { part.derived = `cf. ${word} ${meaning}`.trim(); return; }
  const related = parseRelated(word, side);
  part.syn = related.syn;
  part.ant = related.ant;
  const all = [...part.syn, ...part.ant];
  if (all.length === 1) all[0].note ||= meaning;
  if (tag || part.senses.length) retag(part, number);
}

const retag = (part, n) => { for (const f of ['syn', 'ant', 'ex']) part[f].forEach((x) => { x.n ||= n; }); };

function mergeRow(prev, part, keepNumber = false) {
  let n = 0;
  part.senses.forEach((s) => {
    const same = prev.senses.find((x) => x.ko === s.ko);
    if (same) { n = same.n; return; }
    n = keepNumber && !prev.senses.some((x) => x.n === s.n) ? s.n : Math.max(0, ...prev.senses.map((x) => x.n)) + 1;
    prev.senses.push({ ...s, n, pos: s.pos || prev.senses.at(-1)?.pos || '' });
  });
  // 줄마다 뜻이 있으면, 그 줄의 유의어와 예문은 그 뜻의 것이다.
  if (part.senses.length === 1) {
    if (prev.senses.length > 1) retag(prev, 1);
    for (const f of ['syn', 'ant', 'ex']) part[f].forEach((x) => { x.n = n; });
  }
  for (const f of ['syn', 'ant']) {
    prev[f].push(...part[f].filter((x) => !prev[f].some((y) => y.n === x.n && y.w === x.w)));
  }
  prev.ex.push(...part.ex.filter((x) => !prev.ex.some((y) => y.en === x.en)));
  for (const f of ['level', 'group']) prev[f] ||= part[f];
  for (const f of ['derived', 'origin']) {
    if (part[f] && !prev[f].includes(part[f])) prev[f] = [prev[f], part[f]].filter(Boolean).join('\n');
  }
}

// ── 확인 ─────────────────────────────────────────────────

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 예문에서 표제어가 쓰인 부분을 찾는 정규식. 규칙 변화(-s, -ed, -ing 등)와 불규칙 동사의 변화(took, taken)까지 찾는다. */
export function headwordPattern(word) {
  const core = word.replace(/\([^)]*\)/g, ' ').replace(/[~…]|\.\.\./g, ' ').trim().split(/\s+/);
  if (!core[0]) return null;
  const inflect = (w) => {
    const e = escapeRe(w);
    const forms = [`${e}(?:s|es|d|ed|ing|ly|r|er|st|est)?`];
    if (/e$/i.test(w)) forms.push(`${escapeRe(w.slice(0, -1))}(?:ing|y|able)`);
    if (/[^aeiou]y$/i.test(w)) forms.push(`${escapeRe(w.slice(0, -1))}(?:ies|ied|ier|iest|ily)`);
    if (/[aeiou][bdglmnprt]$/i.test(w)) forms.push(`${e}${escapeRe(w.at(-1))}(?:ed|ing|er|est)`);
    return `(?:${[...forms, ...irregularForms(w)].join('|')})`;
  };
  return new RegExp(`(?<![A-Za-z])${core.map(inflect).join('\\s+')}(?![A-Za-z])`, 'i');
}

/** 저장 전에 확인할 만한 점. 막지는 않고 알려 주기만 한다. */
export function checkWords(words) {
  const seen = new Set();
  return words.map((w) => {
    const notes = [];
    const key = w.word.toLowerCase();
    if (seen.has(key)) notes.push('중복된 단어');
    seen.add(key);
    if (!w.senses.length) notes.push('뜻 없음');
    if (w.ex.some((e) => !e.ko)) notes.push('예문 해석 없음');
    const re = headwordPattern(w.word);
    if (re && w.ex.some((e) => !re.test(e.en))) notes.push('예문에서 단어를 못 찾음');
    const known = new Set(w.senses.map((s) => s.n));
    if (w.senses.length > 1 && [...w.syn, ...w.ant, ...w.ex].some((x) => x.n && !known.has(x.n))) notes.push('뜻 번호가 안 맞음');
    return notes;
  });
}
