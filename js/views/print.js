// A4 인쇄. 화면에서 종이 그대로 미리 보고, 보이는 대로 인쇄한다.
import { h, topbar, segment, markHeadword, lengthClass, posMark } from '../ui.js';
import * as store from '../store.js';
import { bySense } from '../word.js';
import { buildExam, wordBank, fitCounts, firstLetters } from '../exam.js';
import { groupsOf, scopeOf } from '../scope.js';
import { missing } from './deck.js';

const KEY = 'wordcard:print';
const DEFAULTS = {
  font: 'Pretendard',
  book: { cols: 1, size: 9, hide: 'none', show: { rel: true, ex: true, exKo: true, derived: false, origin: false } },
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
    const base = groups.length ? groups.filter((g) => picked.has(g)).join(', ') : '';
    const last = Math.min(to || all.length, all.length);
    return from > 1 || last < all.length ? `${base} ${from}~${last}번째`.trim() : base;
  };

  let job = 0;
  async function render() {
    const mine = ++job;
    save();
    // 글꼴이 준비된 다음에 재야 줄 수가 정확하다.
    await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 12px "${options.font}"`, '가A')));
    if (mine !== job) return;
    const host = h('div', { class: 'measure', 'aria-hidden': 'true' });
    document.body.append(host);
    try {
      const ctx = { host, title, range: rangeText(), words: words(), font: options.font, o };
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
    field('제목', h('input', { type: 'text', value: title, maxlength: '80', oninput: (e) => { title = e.target.value; render(); } })),
    groups.length > 0 && group('범위', h('div', { class: 'checks' }, groups.map((g) => check(g, picked.has(g), (on) => { on ? picked.add(g) : picked.delete(g); resetRange(); })))),
    group(groups.length ? '그중 몇 번째 단어부터 몇 번째까지' : '몇 번째 단어부터 몇 번째까지', h('div', { class: 'range' }, fromInput, '~', toInput)),
    group('글꼴', segment('글꼴', options.font, [['Pretendard', '프리텐다드'], ['Paperlogy', '페이퍼로지']], (v) => { options.font = v; render(); })),
    kind === 'book' ? [
      group('한 줄에 단어 수', segment('한 줄에 단어 수', o.cols, [1, 2, 3, 4].map((n) => [n, `${n}개`]), (v) => { o.cols = v; render(); })),
      number('글자 크기 (pt)', o.size, 6, 14, (v) => { o.size = v; render(); }, '0.5'),
      group('가리기', segment('가리기', o.hide, [['none', '없음'], ['meaning', '뜻 빈칸'], ['word', '단어 빈칸']], (v) => { o.hide = v; render(); })),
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

const paper = ({ font, o }, cls, ...content) => h('section', { class: `paper ${cls}`, style: `--print-font:"${font}";--fs:${o.size}pt` }, content);

function layoutBook(ctx) {
  const { o, words, title, range, host } = ctx;
  const line = (cls = '') => h('span', { class: `rule ${cls}` });
  const hideWord = o.hide === 'word', hideMeaning = o.hide === 'meaning';
  const rel = (g) => (g.syn.length || g.ant.length) && o.show.rel ? h('p', { class: 'b-rel' },
    [['=', g.syn], ['↔', g.ant]].map(([mark, list]) => list.length > 0 && h('span', { class: mark === '=' ? 'syn' : 'ant' }, h('i', null, mark), list.map((r) => (r.note && !hideMeaning ? `${r.w} (${r.note})` : r.w)).join(', ')))) : null;
  const examples = (g, w) => o.show.ex && g.ex.map((e) => h('p', { class: 'b-ex' },
    h('span', null, markHeadword(e.en, w.word, (t) => (hideWord ? line('short') : h('b', null, t)))),
    o.show.exKo && e.ko && !hideMeaning && h('small', null, e.ko)));

  const entries = words.map((w, i) => {
    const { senses, loose } = bySense(w);
    const group = (g, head) => h('div', { class: 'b-sense' }, h('div', null, head, rel(g)), h('div', null, examples(g, w)));
    const extra = loose.syn.length || loose.ant.length || loose.ex.length;
    return h('article', { class: 'entry' },
      h('header', null, h('span', { class: 'b-no' }, i + 1),
        hideWord ? line() : h('strong', { class: lengthClass(w.word) }, w.word)),
      h('div', null,
        senses.map((s) => group(s, h('p', { class: 'b-ko' }, senses.length > 1 && h('i', null, s.n), hideMeaning ? line('long') : [posMark(s.pos), s.ko]))),
        extra > 0 && group(loose),
        o.show.derived && w.derived && !hideMeaning && h('p', { class: 'b-more' }, w.derived),
        o.show.origin && w.origin && !hideMeaning && h('p', { class: 'b-more' }, w.origin)));
  });

  const newPage = (first) => {
    const cols = Array.from({ length: o.cols }, () => h('div', { class: 'b-col' }));
    const body = h('div', { class: 'b-cols' }, cols);
    const page = paper(ctx, `book ${['', 'one', 'two', 'narrow', 'narrow'][o.cols]}`, first ? h('header', { class: 'p-head' }, h('h1', null, title), range && h('p', null, range)) : null, body, h('footer', null));
    host.append(page);
    return { page, cols, limit: body.clientHeight };
  };
  // 단어 하나가 두 단으로 쪼개지지 않게, 높이를 재면서 단을 채운다.
  const pages = [newPage(true)];
  let col = 0;
  for (const entry of entries) {
    let now = pages.at(-1);
    now.cols[col].append(entry);
    if (now.cols[col].scrollHeight > now.limit && now.cols[col].children.length > 1) {
      if (++col === o.cols) { col = 0; now = newPage(false); pages.push(now); }
      now.cols[col].append(entry);
    }
  }
  pages.forEach((p, i) => { p.page.querySelector('footer').textContent = pages.length > 1 ? `${i + 1} / ${pages.length}` : ''; });
  return pages.map((p) => p.page);
}

function layoutExam(ctx, exam) {
  const { o, title, range, host } = ctx;
  const heads = {
    meaning: ['다음 단어의 뜻을 쓰시오.', 'table three'],
    syn: ['다음 단어의 유의어를 주어진 첫 글자로 시작하여 쓰시오.', 'table two'],
    ant: ['다음 단어의 반의어를 주어진 첫 글자로 시작하여 쓰시오.', 'table two'],
    cloze: ['빈칸에 들어갈 단어를 <보기>에서 골라 쓰시오. (필요하면 형태를 바꿀 것)', 'cloze'],
  };
  const letters = (text) => h('span', { class: 'letters' }, firstLetters(text).map((c) => h('span', null, c)));
  const word = (text) => h('b', { class: lengthClass(text) }, text);
  const head = (name, total) => h('header', { class: 'x-head' },
    h('div', { class: 'x-title' }, h('h1', null, name), range && h('p', null, range)),
    total && [h('div', null, h('span', null, '이름')), h('div', null, h('span', null, '점수'), h('span', null, `/ ${total}`))]);
  const span = (a, b) => (a === b ? `[${a}]` : `[${a}~${b}]`);

  const sheet = (counts) => {
    let no = 0;
    const section = (k, make, before) => {
      if (!counts[k]) return null;
      const first = no + 1;
      const items = exam[k].slice(0, counts[k]).map((x) => h('li', null, h('i', null, ++no), make(x)));
      // 표의 마지막 줄이 비지 않게 빈칸을 채운다.
      const cols = { meaning: 3, syn: 2, ant: 2 }[k] || 1;
      while (items.length % cols) items.push(h('li', { class: 'pad' }));
      return h('section', { class: 'x-part' }, h('h2', null, h('b', null, span(first, no)), ` ${heads[k][0]}`), before, h('ol', { class: heads[k][1] }, items));
    };
    const related = (x) => [word(x.word), h('div', null, x.answers.map(letters))];
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return paper(ctx, 'exam', head(title, total),
      h('div', { class: 'x-body' },
        section('meaning', (x) => [word(x.word), h('div')]),
        section('syn', related), section('ant', related),
        section('cloze', (x) => h('p', null, x.before, h('span', { class: 'rule' }), x.after),
          h('div', { class: 'bank' }, h('span', null, '보 기'), h('p', null, wordBank(exam, counts.cloze).map((w) => h('span', null, w)))))));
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
      const items = exam[k].slice(0, counts[k]).map((x) => h('li', null, h('i', null, ++no), h('p', null, text(x))));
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
