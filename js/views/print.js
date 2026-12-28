// A4 인쇄. 화면에서 종이 그대로 미리 보고, 보이는 대로 인쇄한다.
import { h, icon, topbar, segment, chip, stepRow, markHeadword, lengthClass, posMark } from '../ui.js';
import * as store from '../store.js';
import { bySense, relText } from '../word.js';
import { headwordPattern } from '../importer.js';
import { pieces } from '../marks.js';
import { enableMarks } from '../marker.js';
import { buildExam, wordBank, fitCounts, firstLetters } from '../exam.js';
import { groupsOf, scopeOf, shortRange, saysRange, splitRange } from '../scope.js';
import { missing } from './deck.js';
import { FROM, pickFrom, fromBar } from './board.js';

const KEY = 'wordcard:print';
const DEFAULTS = {
  font: 'Pretendard',
  book: { style: 'basic', cols: 'auto', size: 9, hide: 'none', show: { pos: true, rel: true, ex: true, exKo: true, derived: false, origin: false } },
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

export function printView(id, kind) {
  const d = store.deck(id);
  if (!d) return missing();
  const options = loadOptions();
  const o = options[kind];
  const groups = groupsOf(d);
  const picked = new Set(scopeOf(d) ? [scopeOf(d)] : groups);
  const firstTitle = kind === 'exam' ? `${d.name} 시험` : d.name;
  let title = firstTitle;
  let kindOf = 'all';      // 전체, 북마크, 틀린 단어 가운데 넣을 것
  let from = 1, to = 0;
  let exam = null;

  const sheets = h('div', { class: 'sheets' });
  const note = h('p', { class: 'print-note', role: 'status' });
  const tell = (main, ...more) => note.replaceChildren(h('b', null, main), ...more.filter(Boolean).map((x) => h('span', null, x)));
  const save = () => localStorage.setItem(KEY, JSON.stringify(options));

  const ofGroups = () => d.words.filter((w) => !groups.length || !w.group || picked.has(w.group));
  const inGroups = () => pickFrom(d, ofGroups(), kindOf);
  const words = () => { const all = inGroups(); return all.slice(from - 1, to || all.length); };
  // 종이에 쓰는 제목과 그 옆에 붙이는 범위
  const heading = () => {
    const all = inGroups();
    // 모아 보기의 범위는 단어장 이름이라, 모두 넣을 때는 적지 않는다. 제목에 이미 있는 범위도 되풀이하지 않는다.
    const base = d.isSet && picked.size === groups.length ? '' : shortRange(groups.filter((g) => picked.has(g)), groups);
    const last = Math.min(to || all.length, all.length);
    const t = splitRange(title, groups);
    // 'Day3-4' 단어장에서 Day 03만 뽑으면 제목의 Day를 Day 03으로 바꿔 쓴다. 직접 고친 제목은 그대로 둔다.
    const swap = base && !d.isSet && title === firstTitle && t.length === 3 && !saysRange(title, base);
    const range = [!swap && !saysRange(title, base) && base, kindOf !== 'all' && FROM[kindOf][0], (from > 1 || last < all.length) && `${from}~${last}번째`].filter(Boolean).join(' ');
    return { title: swap ? t[0] + base + t[2] : title, range };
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
      const ctx = { id, host, ...heading(), groups, folder: store.folder(d.folder)?.name || 'VOCA', words: words(), font: options.font, o };
      if (!ctx.words.length) { sheets.replaceChildren(); tell('이 범위에 단어가 없어요'); return; }
      if (kind === 'book') {
        const { pages, total } = o.style === 'list' ? layoutList(ctx) : layoutBook(ctx);
        tell(`A4 ${pages.length}장`, `${total}${o.style === 'list' ? '줄' : '단어'}`);
        sheets.replaceChildren(...pages);
      } else {
        exam ||= buildExam(ctx.words);
        const { pages, counts, cut } = layoutExam(ctx, exam);
        const total = counts.meaning + counts.syn + counts.ant + counts.cloze;
        tell(`${total}문항`, `뜻 ${counts.meaning}, 유의어 ${counts.syn}, 반의어 ${counts.ant}, 예문 ${counts.cloze}`, cut && '한 장에 맞추려고 문항을 줄였어요.');
        sheets.replaceChildren(...pages);
      }
      scale();
    } finally { host.remove(); }
  }
  const redraw = () => { exam = null; render(); };
  if (kind === 'book') enableMarks(sheets, id, render);

  // 넓은 화면에서는 두 장을 나란히, 폰에서는 옆으로 넘겨 보게 다음 장이 조금 보이도록 줄인다. 인쇄에는 영향이 없다.
  function scale() {
    const page = sheets.firstElementChild;
    if (!page) return;
    sheets.style.setProperty('--zoom', '1');
    const wide = page.offsetWidth;
    const room = sheets.clientWidth;
    if (!wide || !room) return;
    const many = sheets.children.length > 1;
    const swipe = getComputedStyle(sheets).overflowX === 'auto';
    sheets.style.setProperty('--zoom', String(swipe ? (many ? room * 0.84 : room - 36) / wide : many && room > wide * 1.35 ? (room - 22) / 2 / wide : Math.min(1.25, room / wide)));
  }
  const watch = new ResizeObserver(() => { if (sheets.isConnected) scale(); });
  watch.observe(sheets);

  // ── 설정 ──
  const field = (label, el) => h('label', { class: 'field' }, h('span', null, label), el);
  const group = (label, ...el) => h('div', { class: 'field' }, h('span', null, label), el);
  const number = (label, value, min, max, set) => field(label, h('input', {
    type: 'number', value: String(value), min: String(min), max: String(max), inputmode: 'numeric',
    onchange: (e) => { const v = Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)); e.target.value = String(v); set(v); },
  }));
  const chips = (label, list) => h('div', { class: 'chips', role: 'group', 'aria-label': label }, list);
  const sizeRow = (min, max) => stepRow('글자 크기', o.size, { min, max, by: 0.5, show: (v) => `${v}pt` }, (v) => { o.size = v; render(); });

  // 넣을 단어: Day, 북마크나 틀린 단어만, 몇 번째부터 몇 번째까지
  const kinds = h('div', { class: 'print-kinds' });
  const drawKinds = () => {
    const words = ofGroups();
    if (!pickFrom(d, words, kindOf).length) kindOf = 'all';
    kinds.replaceChildren(fromBar(d, words, kindOf, (v) => { kindOf = v; resetRange(); }) || '');
  };
  const toInput = h('input', { type: 'number', min: '1', 'aria-label': '마지막 단어', inputmode: 'numeric', onchange: (e) => { to = Math.max(from, Number(e.target.value) || 0); redraw(); } });
  const fromInput = h('input', { type: 'number', min: '1', 'aria-label': '첫 단어', inputmode: 'numeric', onchange: (e) => { from = Math.max(1, Math.min(Number(e.target.value) || 1, inGroups().length)); e.target.value = String(from); if (to && to < from) { to = from; toInput.value = String(to); } redraw(); } });
  const showRange = () => { from = 1; to = 0; fromInput.value = '1'; toInput.value = String(inGroups().length); };
  const resetRange = () => { showRange(); redraw(); };
  drawKinds();
  showRange();

  // 한 줄씩 모양에서는 예문처럼 못 쓰는 설정을 숨긴다.
  const onlyIn = (style, ...els) => els.map((el) => { el.dataset.style = style; el.hidden = o.style !== style; return el; });
  const setStyle = (v) => {
    o.style = v;
    for (const el of controls.querySelectorAll('[data-style]')) el.hidden = el.dataset.style !== v;
    render();
  };
  const show = (k, label) => chip(label, o.show[k], (on) => { o.show[k] = on; render(); });
  const print = (cls) => h('button', { class: `btn primary ${cls}`, type: 'button', onclick: () => window.print() }, '인쇄 또는 PDF 저장');

  const controls = h('aside', { class: 'card controls' },
    note, print('wide pc-only'),
    field('제목', h('input', { type: 'text', id: 'print-title', value: title, maxlength: '80', oninput: (e) => { title = e.target.value; render(); } })),
    group('넣을 단어',
      groups.length > 1 && chips('범위', groups.map((g) => chip(g, picked.has(g), (on) => { on ? picked.add(g) : picked.delete(g); drawKinds(); resetRange(); }))),
      kinds, h('div', { class: 'range' }, fromInput, h('span', null, '번째부터'), toInput, h('span', null, '번째까지'))),
    kind === 'book' ? [
      group('단어장 모양', segment('단어장 모양', o.style, [['basic', '기본'], ['list', '유반의어도 한 줄씩']], setStyle)),
      group('한 줄에 단어 수', segment('한 줄에 단어 수', o.cols, [['auto', '자동'], ...[1, 2, 3, 4].map((n) => [n, `${n}개`])], (v) => { o.cols = v; render(); })),
      group('넣을 내용', chips('넣을 내용', [show('rel', '유의어·반의어'),
        ...onlyIn('list', show('pos', '품사')),
        ...onlyIn('basic', show('ex', '예문'), show('exKo', '예문 해석'), show('derived', '파생어'), show('origin', '어원'))])),
      group('가리기', segment('가리기', o.hide, [['none', '없음'], ['meaning', '뜻 빈칸'], ['word', '단어 빈칸']], (v) => { o.hide = v; render(); })),
      sizeRow(6, 14),
    ] : [
      group('문항 수', h('div', { class: 'pair counts' }, [['meaning', '뜻 쓰기'], ['syn', '유의어 쓰기'], ['ant', '반의어 쓰기'], ['cloze', '예문 빈칸']].map(([k, label]) => number(label, o[k], 0, 100, (v) => { o[k] = v; render(); })))),
      h('button', { class: 'btn plain', type: 'button', onclick: redraw }, icon('shuffle'), '문제 다시 뽑기'),
      group('인쇄할 것', segment('인쇄할 것', o.pages, [['both', '시험지+정답'], ['exam', '시험지만'], ['key', '정답만']], (v) => { o.pages = v; render(); })),
      sizeRow(7, 11),
    ],
    group('글꼴', segment('글꼴', options.font, [['Pretendard', '프리텐다드'], ['Paperlogy', '페이퍼로지'], ['SUIT', '수트']], (v) => { options.font = v; render(); })),
    kind === 'book' && h('p', { class: 'hint' }, '미리보기에서 글자를 선택하면 형광펜과 글자색을 칠할 수 있어요.'));
  render();
  return h('div', { class: 'print-view' }, topbar(kind === 'exam' ? '시험지' : '단어장 인쇄', `/d/${id}`), h('main', { class: 'print-main' }, controls, sheets, h('div', { class: 's-act phone-only' }, print(''))));
}

// ── 종이 ───────────────────────────────────────────────────

// 미리보기의 제목을 누르면 설정의 제목 칸으로 간다.
const focusTitle = () => { const el = document.getElementById('print-title'); el.focus(); el.select(); };

// 제목 옆에 범위를 붙인다. 제목 안에 적힌 Day 3-4도 붙인 범위처럼 파란색으로 쓴다.
const paperTitle = ({ range, groups }, title, tag = 'h1') => h(tag, { class: 'edit-title', title: '제목 고치기', onclick: focusTitle },
  splitRange(title, groups).map((t, i) => (i % 2 ? h('span', { class: 'p-range' }, t) : t)),
  range && [' ', h('span', { class: 'p-range' }, range)]);
const two = (n) => String(n).padStart(2, '0');

const paper = ({ font, o }, cls, ...content) => h('section', { class: `paper ${cls}`, style: `--print-font:"${font}";--fs:${o.size}pt` }, content);

/** 칸 하나에서 from부터 to까지를 칠한 표시와 함께 그린다. */
const marked = (text, marks, field) => (from, to) => pieces(text, marks, field, from, to)
  .map((p) => (p.styles.length ? h('mark', { class: p.styles.map((c) => `m-${c}`).join(' ') }, p.text) : p.text));

/**
 * 칠한 표시를 입혀 한 칸을 그리는 함수를 만든다.
 * head를 주면 예문 속 표제어를 head(내용)으로 감싼다.
 */
const painter = (w, marks = []) => (field, text, head) => {
  const draw = marked(text, marks, field);
  const m = head && headwordPattern(w.word)?.exec(text);
  const end = m && m.index + m[0].length;
  return h('span', { 'data-f': field }, m ? [draw(0, m.index), head(draw(m.index, end)), draw(end, text.length)] : draw(0, text.length));
};

/** 단어장 한 장. 높이를 잴 수 있게 host에 붙여서 돌려준다. 큰 제목은 첫 장에만 쓰고, 다음 장부터는 위쪽에 작게 쓴다. */
function bookPage(ctx, count, cls, total, unit = '단어') {
  const cols = Array.from({ length: count }, () => h('div', { class: 'b-col' }));
  const page = paper(ctx, `book c${count} ${cls}`,
    ctx.host.children.length ? h('header', { class: 'p-run' }, paperTitle(ctx, ctx.title, 'span')) : h('header', { class: 'p-head' }, paperTitle(ctx, ctx.title),
      h('div', null, h('p', null, `총 ${total}${unit}`), h('p', null, '이름', h('span', { class: 'rule' })))),
    h('div', { class: 'b-cols' }, cols), h('footer', null, h('span'), h('span', null, ctx.folder)));
  ctx.host.append(page);
  return { page, cols, limit: cols[0].clientHeight };
}
const numbered = (pages) => pages.map(({ page }, i) => {
  page.querySelector('footer span').textContent = `${i + 1} / ${pages.length}`;
  return page;
});

/** 단어장. 한 단어가 한 줄이고, 줄 사이는 가는 선 하나로만 나눈다. */
function layoutBook(ctx) {
  const { id, o, words } = ctx;
  const hasEx = o.show.ex && words.some((w) => w.ex.length);
  // 자동: 예문이 있으면 1단, 없으면 2단
  const count = o.cols === 'auto' ? (hasEx ? 1 : 2) : o.cols;
  const line = (cls = '') => h('span', { class: `rule ${cls}` });
  const hideWord = o.hide === 'word', hideMeaning = o.hide === 'meaning';
  const rel = (g, paint) => (g.syn.length || g.ant.length) && o.show.rel ? h('p', { class: 'b-rel' },
    [['syn', '='], ['ant', '↔']].map(([key, sign]) => g[key].length > 0 && h('span', { class: key }, h('i', null, sign),
      // 뜻을 가릴 때는 우리말 풀이도 뺀다.
      hideMeaning ? g[key].map((r) => r.w).join(', ') : paint(key + g.n, relText(g[key]))))) : null;
  const en = (e, w, paint) => h('span', null, hideWord ? markHeadword(e.en, w.word, () => line('short')) : paint(`en${w.ex.indexOf(e)}`, e.en, (t) => h('b', null, t)));
  const ko = (e, w, paint) => o.show.exKo && e.ko && !hideMeaning && h('small', null, paint(`ex${w.ex.indexOf(e)}`, e.ko));

  const entry = (w, i) => {
    const { senses, loose } = bySense(w);
    const paint = painter(w, store.wordProgress(id, w.id).marks);
    const meaning = (s) => h('p', { class: 'b-ko' }, senses.length > 1 && h('i', null, s.n), hideMeaning ? line('long') : [posMark(s.pos), paint(`ko${s.n}`, s.ko)]);
    const groups = [...senses, ...(loose.syn.length || loose.ant.length || loose.ex.length ? [{ n: 0, ...loose }] : [])];
    const more = !hideMeaning && [['derived', w.derived], ['origin', w.origin]].map(([k, text]) => o.show[k] && text && h('p', { class: 'b-more' }, paint(k, text)));
    return h('article', { class: 'entry', 'data-w': w.id }, h('span', { class: 'b-no' }, two(i + 1)),
      hideWord ? line() : h('strong', { class: lengthClass(w.word) }, paint('word', w.word)),
      h('div', { class: 'b-body' }, groups.map((g) => h('div', { class: 'b-sense' },
        h('div', null, g.ko && meaning(g), rel(g, paint)),
        o.show.ex && g.ex.length > 0 && h('div', null, g.ex.map((e) => h('p', { class: 'b-ex' }, en(e, w, paint), ko(e, w, paint)))))), more));
  };
  const newPage = () => bookPage(ctx, count, hasEx ? 'has-ex' : 'no-ex', words.length);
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
  return { pages: numbered(pages), total: words.length };
}

/** 한 줄씩 단어장. 유의어·반의어도 번호와 뜻이 있는 한 줄이다. 기호도 빈칸도 두지 않는다. */
function layoutList(ctx) {
  const { id, o, words } = ctx;
  const count = o.cols === 'auto' ? 2 : o.cols;
  const firstRows = Math.round(25 * 9 / o.size);   // 첫 장의 한 단에 들어가는 줄 수
  // 단이 좁으면 뜻을 단어 아래에 둔다.
  const stack = count === 4 || count * o.size > 30;
  const hideWord = o.hide === 'word', hideMeaning = o.hide === 'meaning';
  let no = 0;
  const row = (cls, w, word, content, meanings) => h('div', { class: `l-row ${cls}`, 'data-w': w.id }, h('span', { class: 'b-no' }, two(++no)),
    hideWord ? h('span') : h('strong', { class: lengthClass(word) }, content), h('div', null, meanings));

  const rows = words.flatMap((w) => {
    const { senses, loose } = bySense(w);
    const { marks = [] } = store.wordProgress(id, w.id);
    const paint = painter(w, marks);
    const whole = senses.map((s) => s.ko).join(' / ');
    const same = senses.every((s) => s.pos === senses[0].pos) ? senses[0]?.pos : '';
    // 유의어·반의어의 품사는 짝이 되는 뜻의 품사와 같다. 숙어의 짝이 한 단어면 뜻을 보고 동사만 가려낸다.
    const posOf = (g, r) => {
      const pos = g.n ? g.pos : same;
      return pos !== '숙' || /\s/.test(r.w) ? pos : /다$/.test(g.ko || whole) ? '동' : '';
    };
    const line = (pos, ...text) => !hideMeaning && h('p', null, o.show.pos && posMark(pos), h('span', null, text));
    // 유의어는 짝이 되는 뜻을, 반의어는 단어장에 적힌 제 뜻을 쓴다.
    const relatives = (g, key) => {
      const text = relText(g[key]);
      const draw = marked(text, marks, key + g.n);
      const part = (from, to) => h('span', { 'data-f': key + g.n, 'data-text': text, 'data-at': from }, draw(from, to));
      let at = 0;
      return g[key].map((r) => {
        const from = at, end = from + r.w.length, note = end + 2;
        at = r.note ? note + r.note.length + 3 : end + 2;
        return row(key, w, r.w, part(from, end),
          line(posOf(g, r), r.note ? part(note, note + r.note.length) : key === 'syn' ? g.ko || whole : `${w.word}의 반의어`));
      });
    };
    return [
      // 뜻이 여러 개면 뜻마다 한 줄씩 쓴다.
      ...(senses.length ? senses : [{ n: 0, pos: '', ko: '' }]).map((s) => row('head', w, w.word, paint('word', w.word), line(s.pos, paint(`ko${s.n}`, s.ko)))),
      ...(o.show.rel ? [...senses, { n: 0, ...loose }].flatMap((g) => [...relatives(g, 'syn'), ...relatives(g, 'ant')]) : []),
    ];
  });

  const pages = [];
  const newPage = () => {
    const p = bookPage(ctx, count, stack ? 'list stack' : 'list', rows.length, '줄');
    // 다음 장은 제목이 작아 자리가 더 있다. 줄 높이는 첫 장과 비슷하게 두고 줄을 더 넣는다.
    p.rows = pages.length ? Math.floor(p.limit / (pages[0].limit / firstRows)) : firstRows;
    p.page.style.setProperty('--rows', p.rows);
    pages.push(p);
  };
  newPage();
  let col = 0, used = 0, last = null;
  for (const el of rows) {
    // 뜻이 길어 한 줄 높이를 넘으면 두 줄 자리, 세 줄 자리를 쓴다. 4px은 선에 닿지 않게 두는 여백이다.
    const measure = () => {
      const { cols, limit, rows: perCol } = pages.at(-1);
      cols[col].append(el);
      const [, word, meaning] = [...el.children].map((x) => x.offsetHeight);
      const units = Math.min(perCol, Math.ceil(((stack ? word + meaning : Math.max(word, meaning)) + 4) / (limit / perCol)));
      el.style.gridRow = `span ${units}`;
      return units;
    };
    const perCol = pages.at(-1).rows;
    let units = used < perCol ? measure() : 1;
    if (used + units > perCol) {
      // 남은 자리는 앞줄이 넓게 쓰게 해서 단 아래쪽 선을 맞춘다.
      if (used < perCol) { el.remove(); last.el.style.gridRow = `span ${last.units + perCol - used}`; }
      used = 0;
      if (++col === count) { col = 0; newPage(); }
      units = measure();
    }
    used += units;
    last = { el, units };
  }
  return { pages: numbered(pages), total: rows.length };
}

function layoutExam(ctx, exam) {
  const { o, title, host } = ctx;
  const heads = {
    meaning: ['다음 단어의 뜻을 쓰시오.', 'rows three'],
    syn: ['다음 단어의 유의어를 주어진 첫 글자로 시작하여 쓰시오.', 'rows two'],
    ant: ['다음 단어의 반의어를 주어진 첫 글자로 시작하여 쓰시오.', 'rows two'],
    cloze: ['빈칸에 들어갈 단어를 <보기>에서 골라 쓰시오. (필요하면 형태를 바꿀 것)', 'cloze'],
  };
  const letters = (text) => h('span', { class: 'letters' }, firstLetters(text).map((c) => h('span', null, c)));
  const word = (text) => h('b', { class: lengthClass(text) }, text);
  const head = (name, total) => h('header', { class: 'p-head' }, paperTitle(ctx, name),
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
