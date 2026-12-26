// A4 인쇄. 화면에서 종이 그대로 미리 보고, 보이는 대로 인쇄한다.
import { h, topbar, segment, markHeadword, lengthClass, posMark } from '../ui.js';
import * as store from '../store.js';
import { bySense, relText, splitTop } from '../word.js';
import { headwordPattern } from '../importer.js';
import { pieces } from '../marks.js';
import { enableMarks } from '../marker.js';
import { buildExam, wordBank, fitCounts, firstLetters } from '../exam.js';
import { groupsOf, scopeOf } from '../scope.js';
import { missing } from './deck.js';

const KEY = 'wordcard:print';
const DEFAULTS = {
  font: 'Pretendard',
  book: { cols: 'auto', size: 9, hide: 'none', show: { rel: true, ex: true, exKo: true, derived: false, origin: false } },
  exam: { size: 8.5, meaning: 30, syn: 20, ant: 10, cloze: 14, pages: 'both' },
};
function loadOptions() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 처음이면 기본값 */ }
  return {
    font: saved.font || DEFAULTS.font,
    book: { ...DEFAULTS.book, ...saved.book, show: { ...DEFAULTS.book.show, ...saved.book?.show } },
    exam: { ...DEFAULTS.exam, ...saved.exam },
  };
}

/** 이어진 범위는 처음과 끝만 쓴다: Day 03, Day 04, Day 05 → Day 03-05 */
export function shortRange(picked, all) {
  const at = all.indexOf(picked[0]);
  if (picked.length < 2 || picked.some((g, i) => all[at + i] !== g)) return picked.join(', ');
  const prefix = /^\D*/.exec(picked[0])[0];
  const last = picked.at(-1);
  return `${picked[0]}-${prefix && last.startsWith(prefix) ? last.slice(prefix.length) : last}`;
}

export function printView(id, kind) {
  const d = store.deck(id);
  if (!d) return missing();
  const options = loadOptions();
  const o = options[kind];
  const groups = groupsOf(d);
  const picked = new Set(scopeOf(d) ? [scopeOf(d)] : groups);
  let title = kind === 'exam' ? `${d.name} 시험` : d.name;
  let from = 1, to = 0;
  let exam = null;

  const sheets = h('div', { class: 'sheets' });
  const note = h('p', { class: 'hint', role: 'status' });
  const save = () => localStorage.setItem(KEY, JSON.stringify(options));

  const inGroups = () => d.words.filter((w) => !groups.length || !w.group || picked.has(w.group));
  const words = () => { const all = inGroups(); return all.slice(from - 1, to || all.length); };
  const rangeText = () => {
    const all = inGroups();
    const base = shortRange(groups.filter((g) => picked.has(g)), groups);
    const last = Math.min(to || all.length, all.length);
    return from > 1 || last < all.length ? `${base} ${from}~${last}번째`.trim() : base;
  };

  let job = 0;
  async function render() {
    const mine = ++job;
    save();
    // 글꼴이 준비된 다음에 재야 줄 수가 정확하다.
    await Promise.all([...['400', '600', '700'].map((w) => `${w} 12px "${options.font}"`), '700 12px Paperlogy'].map((f) => document.fonts.load(f, '가A')));
    if (mine !== job) return;
    const host = h('div', { class: 'measure', 'aria-hidden': 'true' });
    document.body.append(host);
    try {
      const ctx = { id, host, title, range: rangeText(), words: words(), font: options.font, o };
      if (!ctx.words.length) { sheets.replaceChildren(); note.textContent = '이 범위에 단어가 없어요.'; return; }
      if (kind === 'book') {
        const pages = layoutBook(ctx);
        note.textContent = `${ctx.words.length}단어, A4 ${pages.length}장`;
        sheets.replaceChildren(...pages);
      } else {
        exam ||= buildExam(ctx.words);
        const { pages, counts, cut } = layoutExam(ctx, exam);
        const total = counts.meaning + counts.syn + counts.ant + counts.cloze;
        note.textContent = `뜻 ${counts.meaning}, 유의어 ${counts.syn}, 반의어 ${counts.ant}, 예문 ${counts.cloze}, 모두 ${total}문항${cut ? '. 한 장에 맞추려고 문항을 줄였어요.' : ''}`;
        sheets.replaceChildren(...pages);
      }
      scale();
    } finally { host.remove(); }
  }
  const redraw = () => { exam = null; render(); };
  if (kind === 'book') enableMarks(sheets, id, render);

  // 넓은 화면에서는 두 장을 나란히, 좁은 화면에서는 한 장을 줄여서 보여준다. 인쇄에는 영향이 없다.
  function scale() {
    const page = sheets.firstElementChild;
    if (!page) return;
    sheets.style.setProperty('--zoom', '1');
    const wide = page.offsetWidth;
    const room = sheets.clientWidth;
    if (!wide || !room) return;
    const two = sheets.children.length > 1 && room > wide * 1.35;
    sheets.style.setProperty('--zoom', String(two ? (room - 22) / 2 / wide : Math.min(1.25, room / wide)));
  }
  const watch = new ResizeObserver(() => { if (sheets.isConnected) scale(); });
  watch.observe(sheets);

  // ── 설정 ──
  const field = (label, el, hint) => h('label', { class: 'field' }, h('span', null, label), el, hint && h('small', { class: 'hint' }, hint));
  const number = (label, value, min, max, set, step = '1') => field(label, h('input', {
    type: 'number', value: String(value), min: String(min), max: String(max), step, inputmode: 'decimal',
    onchange: (e) => { const v = Math.min(max, Math.max(min, Number(e.target.value) || min)); e.target.value = String(v); set(v); },
  }));
  const group = (label, el) => h('div', { class: 'field' }, h('span', null, label), el);
  const check = (label, on, set) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => set(e.target.checked) }), label);

  const toInput = h('input', { type: 'number', min: '1', value: String(inGroups().length), inputmode: 'numeric', onchange: (e) => { to = Math.max(from, Number(e.target.value) || 0); redraw(); } });
  const fromInput = h('input', { type: 'number', min: '1', value: '1', inputmode: 'numeric', onchange: (e) => { from = Math.max(1, Math.min(Number(e.target.value) || 1, inGroups().length)); e.target.value = String(from); if (to && to < from) { to = from; toInput.value = String(to); } redraw(); } });
  const resetRange = () => { from = 1; to = 0; fromInput.value = '1'; toInput.value = String(inGroups().length); redraw(); };

  const controls = h('aside', { class: 'controls' },
    h('button', { class: 'btn primary wide', type: 'button', onclick: () => window.print() }, '인쇄 또는 PDF 저장'), note,
    field('제목', h('input', { type: 'text', id: 'print-title', value: title, maxlength: '80', oninput: (e) => { title = e.target.value; render(); } })),
    groups.length > 0 && group('범위', h('div', { class: 'checks' }, groups.map((g) => check(g, picked.has(g), (on) => { on ? picked.add(g) : picked.delete(g); resetRange(); })))),
    group(groups.length ? '그중 몇 번째 단어부터 몇 번째까지' : '몇 번째 단어부터 몇 번째까지', h('div', { class: 'range' }, fromInput, '~', toInput)),
    group('글꼴', segment('글꼴', options.font, [['Pretendard', '프리텐다드'], ['Paperlogy', '페이퍼로지'], ['SUIT', '수트']], (v) => { options.font = v; render(); })),
    kind === 'book' ? [
      group('한 줄에 단어 수', segment('한 줄에 단어 수', o.cols, [['auto', '자동'], ...[1, 2, 3, 4].map((n) => [n, `${n}개`])], (v) => { o.cols = v; render(); })),
      h('p', { class: 'hint' }, '자동은 예문이 있으면 1개, 없으면 2개로 맞춰요.'),
      number('글자 크기 (pt)', o.size, 6, 14, (v) => { o.size = v; render(); }, '0.5'),
      group('가리기', segment('가리기', o.hide, [['none', '없음'], ['meaning', '뜻 빈칸'], ['word', '단어 빈칸']], (v) => { o.hide = v; render(); })),
      h('p', { class: 'hint' }, '미리보기에서 글자를 선택하면 형광펜과 글자색을 칠할 수 있어요.'),
      group('넣을 내용', h('div', { class: 'checks' }, [['rel', '유의어·반의어'], ['ex', '예문'], ['exKo', '예문 해석'], ['derived', '파생어'], ['origin', '어원']]
        .map(([k, label]) => check(label, o.show[k], (on) => { o.show[k] = on; render(); })))),
    ] : [
      h('div', { class: 'pair' }, [['meaning', '뜻 쓰기'], ['syn', '유의어 쓰기'], ['ant', '반의어 쓰기'], ['cloze', '예문 빈칸']].map(([k, label]) => number(label, o[k], 0, 100, (v) => { o[k] = v; render(); }))),
      h('p', { class: 'hint' }, '한 장을 넘으면 문항 수를 자동으로 줄입니다. 유의어나 반의어가 없는 단어는 문제로 나오지 않아요.'),
      number('글자 크기 (pt)', o.size, 7, 11, (v) => { o.size = v; render(); }, '0.5'),
      group('인쇄할 것', segment('인쇄할 것', o.pages, [['both', '시험지+정답'], ['exam', '시험지만'], ['key', '정답만']], (v) => { o.pages = v; render(); })),
      h('button', { class: 'btn', type: 'button', onclick: redraw }, '문제 다시 뽑기'),
    ]);
  render();
  return h('div', { class: 'print-view' }, topbar(kind === 'exam' ? '시험지' : '단어장 인쇄', `/d/${id}`), h('main', { class: 'print-main' }, controls, sheets));
}

// ── 종이 ───────────────────────────────────────────────────

// 미리보기의 제목을 누르면 설정의 제목 칸으로 간다.
const focusTitle = () => { const el = document.getElementById('print-title'); el.focus(); el.select(); };

// 제목 옆에 범위를 파란색으로 붙인다. 제목에 이미 범위가 적혀 있으면 되풀이하지 않는다.
const plain = (s) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const paperTitle = (title, range) => h('h1', { class: 'edit-title', title: '제목 고치기', onclick: focusTitle }, title,
  range && !plain(title).includes(plain(range)) && h('span', { class: 'p-range' }, ` ${range}`));
const two = (n) => String(n).padStart(2, '0');

const paper = ({ font, o }, cls, ...content) => h('section', { class: `paper ${cls}`, style: `--print-font:"${font}";--fs:${o.size}pt` }, content);

/**
 * 칠한 표시를 입혀 한 칸을 그리는 함수를 만든다.
 * head를 주면 예문 속 표제어를 head(내용)으로 감싼다.
 */
const marked = (text, marks, field) => (from, to) => pieces(text, marks, field, from, to)
  .map((p) => (p.styles.length ? h('mark', { class: p.styles.map((c) => `m-${c}`).join(' ') }, p.text) : p.text));
const painter = (w, marks = []) => (field, text, head) => {
  const draw = marked(text, marks, field);
  const m = head && headwordPattern(w.word)?.exec(text);
  const end = m && m.index + m[0].length;
  return h('span', { 'data-f': field }, m ? [draw(0, m.index), head(draw(m.index, end)), draw(end, text.length)] : draw(0, text.length));
};

/** 단어장. 한 단어가 한 줄이고, 줄 사이는 가는 선 하나로만 나눈다. */
function layoutBook(ctx) {
  const { id, o, words, title, range, host } = ctx;
  const hasEx = o.show.ex && words.some((w) => w.ex.length);
  // 자동: 예문이 있으면 1단, 없으면 2단
  const count = o.cols === 'auto' ? (hasEx ? 1 : 2) : o.cols;
  const line = (cls = '') => h('span', { class: `rule ${cls}` });
  const hideWord = o.hide === 'word', hideMeaning = o.hide === 'meaning';
  // 유의어·반의어도 외워야 할 단어다. 표제어와 똑같은 한 줄로 세우고 뜻도 붙인다.
  const relatives = (g, marks) => o.show.rel && ['syn', 'ant'].flatMap((key) => {
    const text = relText(g[key]);
    const draw = marked(text, marks, key + g.n);
    const part = (from, to) => h('span', { 'data-f': key + g.n, 'data-text': text, 'data-at': from }, draw(from, to));
    // 유의어는 같은 뜻이므로 앞의 뜻 두 개까지만 짧게 되풀이한다.
    const same = key === 'ant' ? '반의어' : splitTop(g.ko || '유의어').slice(0, 2).join(', ');
    let at = 0;
    return g[key].map((r) => {
      const from = at, end = from + r.w.length, note = end + 2;
      at = r.note ? note + r.note.length + 3 : end + 2;
      return h('div', { class: `b-row ${key}` }, hideWord ? line() : h('strong', { class: lengthClass(r.w) }, part(from, end)),
        h('p', { class: 'b-same' }, !hideMeaning && (r.note ? part(note, note + r.note.length) : same)));
    });
  });
  const en = (e, w, paint) => h('span', null, hideWord ? markHeadword(e.en, w.word, () => line('short')) : paint(`en${w.ex.indexOf(e)}`, e.en, (t) => h('b', null, t)));
  const ko = (e, w, paint) => o.show.exKo && e.ko && !hideMeaning && h('small', null, paint(`ex${w.ex.indexOf(e)}`, e.ko));

  const entry = (w, i) => {
    const { senses, loose } = bySense(w);
    const { marks = [] } = store.wordProgress(id, w.id);
    const paint = painter(w, marks);
    const meaning = (s) => h('p', { class: 'b-ko' }, senses.length > 1 && h('i', null, s.n), hideMeaning ? line('long') : [posMark(s.pos), paint(`ko${s.n}`, s.ko)]);
    const groups = [...senses, ...(loose.syn.length || loose.ant.length || loose.ex.length ? [{ n: 0, ...loose }] : [])];
    const more = !hideMeaning && [['derived', w.derived], ['origin', w.origin]].map(([k, text]) => o.show[k] && text && h('p', { class: 'b-more' }, paint(k, text)));
    const headword = (k) => (hideWord ? (k === 0 ? line() : h('span')) : k === 0 ? h('strong', { class: lengthClass(w.word) }, paint('word', w.word))
      : h('strong', { class: `again ${lengthClass(w.word)}` }, w.word));
    return h('article', { class: 'entry', 'data-w': w.id }, h('span', { class: 'b-no' }, two(i + 1)),
      h('div', null, groups.map((g, k) => {
        const side = [o.show.ex && g.ex.map((e) => h('p', { class: 'b-ex' }, en(e, w, paint), ko(e, w, paint))), k === groups.length - 1 && more].flat().filter(Boolean);
        return h('div', { class: 'b-sense' },
          h('div', null, h('div', { class: 'b-row' }, headword(k), g.ko ? meaning(g) : h('p')), relatives(g, marks)),
          side.length > 0 && h('div', { class: 'b-exs' }, side));
      })));
  };
  const related = o.show.rel ? words.reduce((n, w) => n + w.syn.length + w.ant.length, 0) : 0;
  const newPage = () => {
    const cols = Array.from({ length: count }, () => h('div', { class: 'b-col' }));
    const body = h('div', { class: 'b-cols' }, cols);
    const page = paper(ctx, `book c${count} ${hasEx ? 'has-ex' : 'no-ex'}`,
      h('header', { class: 'p-head' }, paperTitle(title, range),
        h('div', null, h('p', null, `총 ${words.length}단어${related ? `, 유반의어 ${related}개` : ''}`), h('p', null, '이름', h('span', { class: 'rule' })))),
      body, h('footer', null, h('span'), h('span', null, 'VOCABULARY')));
    host.append(page);
    return { page, cols, limit: cols[0].clientHeight };
  };
  // 단어 하나가 두 단으로 쪼개지지 않게, 높이를 재면서 단을 채운다.
  const pages = [newPage()];
  let col = 0;
  for (const block of words.map(entry)) {
    let now = pages.at(-1);
    now.cols[col].append(block);
    if (now.cols[col].scrollHeight > now.limit && now.cols[col].children.length > 1) {
      // 다 찬 단은 남는 높이를 줄마다 고르게 나눠 아래쪽 선을 맞춘다.
      now.cols[col].lastChild.remove();
      now.cols[col].classList.add('full');
      if (++col === count) { col = 0; now = newPage(); pages.push(now); }
      now.cols[col].append(block);
    }
  }
  pages.forEach((p, i) => { p.page.querySelector('footer span').textContent = `${i + 1} / ${pages.length}`; });
  return pages.map((p) => p.page);
}

function layoutExam(ctx, exam) {
  const { o, title, range, host } = ctx;
  const heads = {
    meaning: ['다음 단어의 뜻을 쓰시오.', 'rows three'],
    syn: ['다음 단어의 유의어를 주어진 첫 글자로 시작하여 쓰시오.', 'rows two'],
    ant: ['다음 단어의 반의어를 주어진 첫 글자로 시작하여 쓰시오.', 'rows two'],
    cloze: ['빈칸에 들어갈 단어를 <보기>에서 골라 쓰시오. (필요하면 형태를 바꿀 것)', 'cloze'],
  };
  const letters = (text) => h('span', { class: 'letters' }, firstLetters(text).map((c) => h('span', null, c)));
  const word = (text) => h('b', { class: lengthClass(text) }, text);
  const head = (name, total) => h('header', { class: 'p-head' }, paperTitle(name, range),
    total && h('div', null, h('p', null, '점수', h('span', { class: 'rule' }), `/ ${total}`), h('p', null, '이름', h('span', { class: 'rule' }))));
  const span = (a, b) => (a === b ? `${a}` : `${a}~${b}`);

  const sheet = (counts) => {
    let no = 0;
    const section = (k, make, before) => {
      if (!counts[k]) return null;
      const first = no + 1;
      const items = exam[k].slice(0, counts[k]).map((x) => h('li', null, h('i', null, two(++no)), make(x)));
      return h('section', { class: 'x-part' }, h('h2', null, h('b', null, span(first, no)), ` ${heads[k][0]}`), before, h('ol', { class: heads[k][1] }, items));
    };
    const related = (x) => [word(x.word), h('div', null, x.answers.map(letters))];
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return paper(ctx, 'exam', head(title, total),
      h('div', { class: 'x-body' },
        section('meaning', (x) => word(x.word)),
        section('syn', related), section('ant', related),
        section('cloze', (x) => h('p', null, x.before, h('span', { class: 'rule' }), x.after),
          h('div', { class: 'bank' }, h('span', null, '보기'), h('p', null, wordBank(exam, counts.cloze).map((w) => h('span', null, w)))))));
  };

  const fits = (counts) => {
    const page = sheet(counts);
    host.replaceChildren(page);
    const body = page.querySelector('.x-body');
    return body.scrollHeight <= body.clientHeight + 1;
  };
  const want = Object.fromEntries(Object.keys(heads).map((k) => [k, Math.min(o[k], exam[k].length)]));
  const counts = fitCounts(want, fits);

  const key = () => {
    let no = 0;
    const list = (k, text) => {
      if (!counts[k]) return null;
      const first = no + 1;
      const items = exam[k].slice(0, counts[k]).map((x) => h('li', null, h('i', null, two(++no)), h('p', null, text(x))));
      return h('section', { class: 'x-part' }, h('h2', null, h('b', null, span(first, no)), ` ${{ meaning: '뜻', syn: '유의어', ant: '반의어', cloze: '예문 빈칸' }[k]}`), h('ol', { class: 'key' }, items));
    };
    const related = (x) => [h('b', null, x.word), ` ${x.answers.join(', ')}`];
    return paper(ctx, 'exam', head(`${title} 정답`),
      h('div', { class: 'x-body' }, list('meaning', (x) => [h('b', null, x.word), ` ${x.answer}`]), list('syn', related), list('ant', related),
        list('cloze', (x) => [h('b', null, x.answer), x.answer.toLowerCase() !== x.word.toLowerCase() && ` (${x.word})`])));
  };
  return {
    counts, cut: Object.keys(want).some((k) => counts[k] < want[k]),
    pages: [o.pages !== 'key' && sheet(counts), o.pages !== 'exam' && key()].filter(Boolean),
  };
}
