import { h, icon, topbar, go, ask, toast, soundButton, starButton, senseList, editableTitle, segment, prefs, setPref, eyeToggle, posMark, unbroken, lengthClass, refresh, popover, sizeRows, voiceSelect, prepareSpeech, speak, speakSoon, toggleRow } from '../ui.js';
import { rise, flip, fillUp } from '../motion.js';
import * as store from '../store.js';
import { emptyWord, parseSenses, parseRelated, parseExamples, parseLevel, formatSenses, formatRelated, formatExamples, formatExamplesKo, formatLevel } from '../word.js';
import { groupsOf, scopeOf, setScope, scopedWords, sections, sectionSize, setSectionSize } from '../scope.js';
import { moveMarks } from '../marks.js';
import { manageDeck } from './manage.js';

const STAGES = ['암기', '리콜', '스펠'];
const FEW_ROWS = 6;   // 학습 방법에서 처음에 보여 줄 구간 수
// 가리기와 거르기는 단어를 고치고 돌아와도 유지한다.
const view = { filter: 'all', cover: 'none', detail: 'full' };
const opened = new Map();   // 단어장별로 펼쳐 둔 구간

export function deckView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const words = scopedWords(d);
  const groups = groupsOf(d);
  /** 이 단계를 통과한 단어의 비율. 다 끝나기 전에는 100이 되지 않는다. */
  const passedPercent = (some, stage) => (some.length ? Math.floor((some.filter((w) => store.wordProgress(id, w.id)[`s${stage}`]).length / some.length) * 100) : 0);
  const list = h('ol', { class: 'words' });

  function drawList() {
    list.className = `words ${view.detail} ${prefs.listKo ? '' : 'no-ko'}`;
    // 번호는 지금 보는 범위의 맨 위부터 1번이다. 걸러 봐도 번호는 그대로다.
    const shown = words.map((w, i) => ({ ...w, index: i + 1 })).filter((w) => {
      const p = store.wordProgress(id, w.id);
      return view.filter === 'star' ? p.star : view.filter === 'wrong' ? p.wrong > 0 : true;
    });
    list.replaceChildren(...(shown.length ? shown.map(row)
      : [h('li', { class: 'none' }, { star: '북마크한 단어가 없어요.', wrong: '틀린 단어가 없어요.', all: '단어가 없어요.' }[view.filter])]));
  }

  // 가려진 칸을 누르면 그 칸만 보인다.
  const cover = (kind, content) => {
    if (view.cover !== kind) return content;
    const el = h('span', {
      class: 'sheet', role: 'button', tabindex: '0', 'aria-label': '가려진 내용 보기',
      onclick: () => { el.classList.toggle('open') ? el.removeAttribute('aria-label') : el.setAttribute('aria-label', '가려진 내용 보기'); },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } },
    }, content);
    return el;
  };

  function row(w) {
    const p = store.wordProgress(id, w.id);
    const say = () => speak(w.word, w.senses[0]?.pos);
    return h('li', { onpointerenter: () => speakSoon(w) },
      h('span', { class: 'w-no' }, w.index),
      h('div', { class: 'w-word' },
        h('p', { class: `headword ${lengthClass(w.word)}` }, cover('word', view.cover === 'word' ? w.word : h('button', { class: 'say', type: 'button', title: '발음 듣기', onclick: say }, w.word))),
        p.wrong > 0 && h('p', { class: 'w-meta' }, `${p.wrong}번 틀림`)),
      h('div', { class: 'w-main' }, senseList(w, { cover }),
        (w.derived || w.origin) && view.cover === 'none' && h('details', { class: 'extra' }, h('summary', null, '파생어·어원'),
          w.derived && h('p', { class: 'pre' }, w.derived), w.origin && h('p', { class: 'pre' }, w.origin))),
      h('div', { class: 'tools' },
        soundButton(w.word, w.senses[0]?.pos),
        starButton(p.star, (on) => store.setStar(id, w.id, on)),
        h('a', { class: 'icon-btn', href: `#/d/${id}/edit/${w.id}`, 'aria-label': `${w.word} 고치기` }, icon('edit'))));
  }

  // ── 구간별 카드 ── 구간마다 단어 카드를 펼쳐 보고, 그 구간을 바로 학습한다.
  const parts = h('div', { class: 'parts' });
  function drawParts() {
    const key = `${id} ${scopeOf(d)} ${sectionSize()}`;
    if (!opened.has(key)) opened.set(key, new Set([0]));
    // 학습 화면과 같은 기준으로 나눠야 구간 번호가 맞는다.
    const list = sections(words.filter((w) => w.senses.length), sectionSize());
    parts.replaceChildren(...list.map((s, i) => part(s, i, opened.get(key))));
  }
  function part({ from, to, words: some }, i, open) {
    const stars = () => some.map((w) => store.wordProgress(id, w.id).star);
    const cards = h('ol', { class: 'grid-cards' }, some.map(card));
    const starAll = starButton(stars().every(Boolean), (on) => {
      some.forEach((w) => store.setStar(id, w.id, on));
      cards.replaceChildren(...some.map(card));
    });
    starAll.setAttribute('aria-label', `${i + 1}구간 모두 북마크`);
    const fold = h('button', {
      class: 'part-name', type: 'button', 'aria-expanded': String(open.has(i)),
      onclick: () => {
        const on = !open.has(i);
        on ? open.add(i) : open.delete(i);
        fold.setAttribute('aria-expanded', String(on));
        el.classList.toggle('open', on);
        if (on) rise(cards.children, { delay: 60 });
      },
    }, h('b', null, `${i + 1}구간`), h('span', null, `${from}~${to}번`), icon('down'));
    const el = h('section', { class: `part ${open.has(i) ? 'open' : ''}` },
      h('header', null, starAll, fold,
        h('nav', { 'aria-label': `${i + 1}구간 학습` }, STAGES.map((_, k) => stageButton(k, some, i + 1)))),
      h('div', { class: 'part-body' }, cards));
    return el;
  }
  function card(w) {
    const face = h('button', {
      onpointerenter: () => speakSoon(w),
      class: `face ${prefs.cardKo ? 'open' : ''}`, type: 'button', 'aria-expanded': String(prefs.cardKo),
      onclick: () => { speak(w.word, w.senses[0]?.pos); flip(el, () => face.setAttribute('aria-expanded', String(face.classList.toggle('open')))); },
    }, h('b', { class: lengthClass(w.word) }, w.word),
    h('span', { class: 'mean' }, w.senses.map((s) => h('span', null, posMark(s.pos) || h('i'), h('span', null, unbroken(s.ko))))));
    const el = h('li', null, face, starButton(store.wordProgress(id, w.id).star, (on) => store.setStar(id, w.id, on)));
    return el;
  }

  // ── 구간별 학습 ── 맨 위 원그래프는 지금 보는 범위 전체, 그 아래는 구간마다 했는지 안 했는지만 보인다.
  const last = store.tests(id)[0];
  const steps = h('nav', { class: 'steps', 'aria-label': '구간별 학습' });
  /** 한 단계를 여는 링크. at이 없으면 지금 보는 범위 전체를 한다. */
  function stageLink(k, some, at, cls, content) {
    const p = passedPercent(some, k + 1);
    const name = `${at ? `${at}구간` : scopeOf(d) || '전체'} ${STAGES[k]} ${p}%`;
    return h('a', { class: `${cls} ${p === 100 ? 'done' : ''}`, style: `--p:${p}%`, href: `#/d/${id}/learn/${k + 1}${at ? `/${at}` : ''}`, 'aria-label': name, title: name }, content(p));
  }
  // 구간별 카드의 단추는 끝낸 만큼 색을 채운다.
  const stageButton = (k, some, at) => stageLink(k, some, at, 'fill btn', (p) => [STAGES[k], p === 100 && icon('check')]);
  const stageRing = (k, some) => stageLink(k, some, 0, 'sum', (p) => [ring(p, h('em', null, p, h('small', null, '%'))), h('span', null, STAGES[k])]);
  const stageMark = (k, some, at) => stageLink(k, some, at, 'mark', () => h('i', null, icon('check')));
  let allRows = false;
  function drawSteps() {
    const usable = words.filter((w) => w.senses.length);
    const list = sections(usable, sectionSize());
    const row = (name, some, at) => h('div', { class: `step-row ${at ? '' : 'all'}` }, h('b', null, name), STAGES.map((_, k) => (at ? stageMark : stageRing)(k, some, at)));
    steps.classList.toggle('long', usable.length > 99);   // 101~110처럼 구간 이름이 길다
    const shown = allRows || list.length <= FEW_ROWS + 1 ? list : list.slice(0, FEW_ROWS);
    steps.replaceChildren(...[row(scopeOf(d) || '전체', usable),
      ...(list.length > 1 ? shown.map((s, i) => row(`${s.from}~${s.to}`, s.words, i + 1)) : []),
      shown.length < list.length && h('button', { class: 'more', type: 'button', onclick: () => { allRows = true; drawSteps(); rise([...steps.children].slice(FEW_ROWS + 1)); } }, `${list.length - shown.length}개 구간 더 보기`, icon('down'))].filter(Boolean));
  }
  drawSteps();
  const main = h('div', { class: 'deck-body' });
  const listControls = () => [
    segment('보기', view.detail, [['full', '자세히'], ['brief', '단어와 뜻만']], (v) => { view.detail = v; redrawList(); }),
    segment('가리기', view.cover, [['none', '모두 보기'], ['meaning', '뜻 가리기'], ['word', '단어 가리기']], (v) => { view.cover = v; redrawList(); }),
    segment('단어 거르기', view.filter, [['all', '전체'], ['star', '북마크'], ['wrong', '틀린 단어']], (v) => { view.filter = v; redrawList(); })];
  const redrawParts = () => { drawParts(); rise(parts.querySelectorAll('.part.open li'), { step: 18 }); };
  const resize = () => { drawParts(); drawSteps(); rise(parts.children); fillUp(steps); fillUp(parts); };
  const listTools = h('div', { class: 'filters pc-only' }, listControls(), eyeToggle('listKo', '예문 해석', drawList));
  const cardTools = h('div', { class: 'filters pc-only' }, sizeSelect(resize), eyeToggle('cardKo', '뜻', redrawParts));
  // 폰에서는 고르는 것들을 아래에서 올라오는 창 하나에 모은다.
  const viewBtn = h('button', { class: 'btn small view-btn', type: 'button', onclick: () => popover('보기', prefs.deck === 'cards'
    ? [h('h2', null, '카드 보기'), h('div', { class: 'field' }, h('span', null, '한 구간의 단어 수'), sizeSelect(resize)), toggleRow('뜻도 함께 보기', 'cardKo', redrawParts)]
    : [h('h2', null, '목록 보기'), listControls().map((x) => h('div', { class: 'field' }, h('span', null, x.getAttribute('aria-label')), x)), toggleRow('예문 해석 보기', 'listKo', drawList)]) }, icon('gear'), '보기');
  /** 거르거나 가려 둔 것이 있으면 단추에 적어 둔다. */
  const markView = () => {
    const on = prefs.deck !== 'cards' && [{ star: '북마크만', wrong: '틀린 단어만' }[view.filter], { meaning: '뜻 가림', word: '단어 가림' }[view.cover]].filter(Boolean).join(', ');
    viewBtn.lastChild.textContent = on || '보기';
    viewBtn.classList.toggle('on', !!on);
  };
  function redrawList() { drawList(); markView(); rise(list.children, { y: 12, step: 22 }); }
  function drawBody() {
    const cards = prefs.deck === 'cards';
    listTools.hidden = cards;
    cardTools.hidden = !cards;
    cards ? drawParts() : drawList();
    markView();
    main.replaceChildren(cards ? parts : list);
  }
  drawBody();
  prepareSpeech(words);
  // 목록과 카드는 화면을 통째로 바꾸는 것이라 거르는 단추들과 떼어 탭으로 둔다.
  const tabs = segment('보여 주는 방식', prefs.deck, [['list', '목록', 'list'], ['cards', '구간별 카드', 'grid']], (v) => {
    setPref('deck', v);
    drawBody();
    rise((v === 'cards' ? parts : list).children);
    fillUp(parts, 120);
  });
  tabs.className = 'view-tabs';

  return h('div', null,
    topbar(editableTitle(d.name, '단어장 이름', (name) => { store.updateDeck(id, { name }); toast('단어장 이름을 바꿨어요.'); refresh(); }), store.folderOf(d) ? `/f/${d.folder}` : '/', h('button', { class: 'text-btn', type: 'button', onclick: () => manageDeck(store.deck(id)) }, '관리'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '설정', onclick: () => popover('설정', [h('h2', null, '설정'), sizeRows(), voiceSelect()]) }, icon('gear'))),
    h('main', { class: 'page deck' },
      h('aside', { class: 'deck-side' },
        groups.length > 1 && rangePicker(d, groups),
        steps,
        h('nav', { class: 'quick', 'aria-label': '바로 가기' },
          [['cards', 'deck', '플래시카드'], ['test', 'check', '테스트', last && `최근 ${last.right}/${last.total}`], ['print/book', 'print', '단어장 인쇄'], ['print/exam', 'edit', '시험지']].map(([to, sign, name, note]) => h('a', { href: `#/d/${id}/${to}` },
            h('i', null, icon(sign)), h('b', null, name), note && h('small', { class: 'pc-only' }, note))))),
      h('section', { class: 'deck-main' },
        h('div', { class: 'view-bar' }, tabs, viewBtn),
        listTools, cardTools,
        main,
        h('a', { class: 'btn add', href: `#/d/${id}/edit/new` }, icon('plus'), '단어 추가'))));
}
deckView.live = true;

/** 끝낸 만큼 도는 원그래프 */
function ring(p, label) {
  const el = h('span', { class: 'ring' });
  el.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26.5"/>${p ? `<circle class="on" cx="30" cy="30" r="26.5" pathLength="100" stroke-dasharray="${p} 100"/>` : ''}</svg>`;
  el.append(label);
  return el;
}

/** 한 구간의 단어 수 고르기 */
export function sizeSelect(apply) {
  const sizes = [...new Set([5, 10, 15, 20, 30, sectionSize()])].filter(Boolean).sort((a, b) => a - b);
  return h('select', { class: 'size', 'aria-label': '한 구간의 단어 수', onchange: (e) => { setSectionSize(Number(e.target.value)); apply(); } },
    sizes.map((k) => h('option', { value: String(k), selected: k === sectionSize() }, `${k}개씩`)),
    h('option', { value: '0', selected: !sectionSize() }, '나누지 않기'));
}

// Day가 몇 개 없으면 버튼으로, 많으면 목록으로 고른다.
function rangePicker(d, groups) {
  const pick = (g) => { setScope(d, g); refresh(); };
  if (groups.length <= 3) return segment('범위', scopeOf(d), [['', '전체'], ...groups.map((g) => [g, g])], pick);
  const count = (g) => d.words.filter((w) => w.group === g).length;
  return h('select', { 'aria-label': '범위', onchange: (e) => pick(e.target.value) },
    h('option', { value: '' }, `전체 (${d.words.length}단어)`),
    groups.map((g) => h('option', { value: g, selected: g === scopeOf(d) }, `${g} (${count(g)}단어)`)));
}

export const missing = () => h('div', null, topbar('단어장', '/'),
  h('main', { class: 'page' }, h('section', { class: 'empty' }, h('h2', null, '단어장을 찾을 수 없어요'),
    h('p', null, '다른 기기에서 삭제했을 수 있어요.'), h('a', { class: 'btn', href: '#/' }, '목록으로'))));

/** 엑셀 칸과 똑같은 형식으로 고친다. */
export function editView(id, wordId) {
  const d = store.deck(id);
  const w = wordId === 'new' ? { ...emptyWord(), group: d ? scopeOf(d) : '' } : d?.words.find((x) => x.id === wordId);
  if (!d || !w) return missing();
  const inputs = {};
  const field = (key, label, value, { rows, hint, ...attrs } = {}) => {
    const el = inputs[key] = h(rows ? 'textarea' : 'input', { type: rows ? null : 'text', rows, autocapitalize: 'off', ...attrs });
    el.value = value;
    return h('label', { class: 'field' }, h('span', null, label), el, hint && h('small', { class: 'hint' }, hint));
  };
  const val = (key) => inputs[key].value.trim();
  const form = h('form', {
    class: 'edit', onsubmit: (e) => {
      e.preventDefault();
      const next = {
        ...w, id: w.id || store.uid(), word: val('word'), group: val('group'), level: parseLevel(val('level')),
        senses: parseSenses(val('senses')), syn: parseRelated(val('syn')).syn, ant: parseRelated(val('ant'), 'ant').ant,
        ex: parseExamples(val('ex'), val('exKo')), derived: val('derived'), origin: val('origin'),
      };
      if (!next.word || !next.senses.length) { toast('단어와 뜻을 입력해 주세요.'); return; }
      const now = store.deck(id)?.words;    // 고치는 동안 다른 기기에서 바뀐 단어장을 덮지 않게 다시 읽는다
      if (!now) { toast('다른 기기에서 이 단어장이 삭제됐어요.'); go('/'); return; }
      store.updateDeck(id, { words: now.some((x) => x.id === next.id) ? now.map((x) => (x.id === next.id ? next : x)) : [...now, next] });
      const { marks } = w.id ? store.wordProgress(id, w.id) : {};
      if (marks?.length) store.setMarks(id, { [w.id]: moveMarks(marks, w, next) });
      go(`/d/${id}`);
    },
  },
  h('div', { class: 'pair three full' }, field('word', '단어', w.word, { required: true }), field('group', 'Day·단원', w.group), field('level', '중요도', formatLevel(w.level))),
  field('senses', '품사 및 뜻', formatSenses(w), { rows: '3', required: true, hint: '뜻이 여러 개면 줄을 바꿔 1, 2, 3 번호를 붙이세요.' }),
  h('div', { class: 'pair' },
    field('syn', '유의어', formatRelated(w, 'syn'), { rows: '2', hint: '뜻마다 다르면 줄마다 [1], [2]를 붙이세요.' }),
    field('ant', '반의어', formatRelated(w, 'ant'), { rows: '2' })),
  field('ex', '예문', formatExamples(w), { rows: '4', hint: '한 줄에 한 문장씩 쓰세요.' }),
  field('exKo', '예문 해석', formatExamplesKo(w), { rows: '4', hint: '예문과 줄 순서를 맞추세요.' }),
  h('div', { class: 'pair full' }, field('derived', '파생어·참고어', w.derived, { rows: '2' }), field('origin', '어원', w.origin, { rows: '2' })),
  h('div', { class: 'row' }, h('button', { class: 'btn primary' }, '저장'),
    w.id && h('button', {
      class: 'btn', type: 'button', onclick: async () => {
        if (!await ask(`'${w.word}'을(를) 단어장에서 지울까요?`, '지우기')) return;
        store.updateDeck(id, { words: store.deck(id).words.filter((x) => x.id !== w.id) });
        go(`/d/${id}`);
      },
    }, '단어 지우기')));
  return h('div', null, topbar(w.id ? '단어 고치기' : '단어 추가', `/d/${id}`), h('main', { class: 'page' }, form));
}
