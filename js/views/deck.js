import { h, icon, topbar, go, toast, soundButton, starButton, senseList, editableTitle, segment, prefs, setPref, posMark, unbroken, headword, cardWord, refresh, popover, prepareSpeech, speak, speakSoon, ring, pocket, menuButton } from '../ui.js';
import { rise, flip, fillUp, play } from '../motion.js';
import * as store from '../store.js';
import { isWrong } from '../review.js';
import { groupsOf, scopeOf, setScope, scopedWords, sections, sectionName, sectionSize, setSectionSize, goal } from '../scope.js';
import { stagesOf, SUBJECTS, wordsFor, subjectsIn, learnPath } from '../course.js';
import { deckItems, exportDeck, chooseDeck } from './manage.js';
import { searchButton } from './search.js';
import { settingsButton } from './settings.js';

const FEW_ROWS = 6;   // 학습 방법에서 처음에 보여 줄 구간 수
// 거르기와 가리기는 단어를 고치고 돌아와도 유지한다. cover는 가릴 것: '' | 'word' | 'meaning'
const view = { filter: 'all', cover: '' };
const opened = new Map();   // 단어장별로 펼쳐 둔 구간

// 모아 보기에 단어가 없을 때 알려 줄 것과, 있을 때 맨 앞에 놓을 단추
const ABOUT = {
  _due: ['오늘 복습할 단어가 없어요', '리콜, 스펠, 테스트에서 맞힌 단어가 1일, 3일, 7일, 14일 뒤에 다시 나와요.', '복습 시작', 2],
  _wrong: ['틀린 단어가 없어요', '문제에서 틀린 단어가 여기에 모여요. 다음에 한 번에 맞히면 빠져요.', '다시 풀기', 2],
  _star: ['북마크한 단어가 없어요', '단어 옆의 별을 누르면 여기에 모여요.', '외우기', 1],
};

export function deckView(id) {
  const d = store.SETS[id] ? store.gather(id) : store.deck(id);
  if (!d) return missing();
  // 찾기에서 고른 단어나 방금 고친 단어로 간다.
  const spot = d.words.find((w) => w.id === goal.word);
  goal.word = '';
  goal.back = `/d/${id}`;
  if (spot) {
    if (scopeOf(d) && spot.group !== scopeOf(d)) setScope(d, '');
    view.filter = 'all';
    setPref('deck', 'list');
  }
  const words = scopedWords(d);
  const groups = groupsOf(d);
  const progress = (w) => store.wordProgress(id, w.id);
  const IS = { all: () => true, star: (p) => p.star, wrong: isWrong };
  const list = h('ol', { class: 'words' });
  let picked = null;   // 여러 단어를 고르는 중이면 고른 단어 id의 모음

  function drawList() {
    list.className = `card words ${picked ? 'picking' : ''} ${prefs.listRel ? '' : 'no-rel'} ${prefs.listEx ? '' : 'no-ex'} ${prefs.listKo ? '' : 'no-ko'}`;
    // 번호는 지금 보는 범위의 맨 위부터 1번이다. 걸러 봐도 번호는 그대로다.
    const shown = words.map((w, i) => ({ ...w, index: i + 1 })).filter((w) => IS[view.filter](progress(w)));
    list.replaceChildren(...(shown.length ? shown.map(row)
      : [h('li', { class: 'none' }, { star: '북마크한 단어가 없어요.', wrong: '틀린 단어가 없어요.', all: '단어가 없어요.' }[view.filter])]));
  }

  // 가려진 칸을 누르면 그 칸만 보인다.
  const cover = (kind, content) => {
    if (view.cover !== kind || picked) return content;
    const el = h('span', {
      class: 'sheet', role: 'button', tabindex: '0', 'aria-label': '가려진 내용 보기',
      onclick: () => { el.classList.toggle('open') ? el.removeAttribute('aria-label') : el.setAttribute('aria-label', '가려진 내용 보기'); },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } },
    }, content);
    return el;
  };

  function row(w) {
    const p = progress(w);
    const say = () => speak(w.word, w.senses[0]?.pos);
    const check = picked && h('input', { type: 'checkbox', checked: picked.has(w.id), 'aria-label': w.word, onchange: () => { check.checked ? picked.add(w.id) : picked.delete(w.id); drawPicked(); } });
    const el = h('li', { 'data-w': w.id, onpointerenter: () => speakSoon(w), onclick: (e) => { if (picked && !e.target.closest('input, button, a, summary')) check.click(); } },
      h('span', { class: 'w-no' }, check || w.index),
      h('div', { class: 'w-word' },
        headword(w.word, cover('word', view.cover === 'word' || picked ? w.word : h('button', { class: 'say', type: 'button', title: '발음 듣기', onclick: say }, w.word))),
        d.isSet && groups.length > 1 && h('p', { class: 'w-meta' }, w.group),
        isWrong(p) && h('p', { class: 'w-meta' }, `${p.wrong}번 틀림`)),
      h('div', { class: 'w-main' }, senseList(w, { cover }),
        (w.derived || w.origin) && !view.cover && h('details', { class: 'extra' }, h('summary', null, '파생어·어원'),
          w.derived && h('p', { class: 'pre' }, w.derived), w.origin && h('p', { class: 'pre' }, w.origin))),
      !picked && h('div', { class: 'tools' },
        soundButton(w.word, w.senses[0]?.pos),
        starButton(p.star, (on) => store.setStar(id, w.id, on)),
        h('a', { class: 'icon-btn', href: `#/d/${store.deckIdOf(id, w.id)}/edit/${w.id}`, 'aria-label': `${w.word} 고치기` }, icon('edit'))));
    return el;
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
  function part({ words: some }, i, open) {
    const name = sectionName(i + 1);
    const stars = () => some.map((w) => progress(w).star);
    const cards = h('ol', { class: 'grid-cards' }, some.map(card));
    const starAll = starButton(stars().every(Boolean), (on) => {
      some.forEach((w) => store.setStar(id, w.id, on));
      cards.replaceChildren(...some.map(card));
    });
    starAll.setAttribute('aria-label', `${name} 모두 북마크`);
    const fold = h('button', {
      class: 'part-name', type: 'button', 'aria-expanded': String(open.has(i)),
      onclick: () => {
        const on = !open.has(i);
        on ? open.add(i) : open.delete(i);
        fold.setAttribute('aria-expanded', String(on));
        el.classList.toggle('open', on);
        if (on) rise(cards.children, { delay: 60 });
      },
    }, h('b', null, name), icon('down'));
    const el = h('section', { class: `part ${open.has(i) ? 'open' : ''}` },
      h('header', null, starAll, fold,
        h('nav', { 'aria-label': `${name} 학습` }, [1, 2, 3].map((no) => stageButton(some, i + 1, 's', no)))),
      h('div', { class: 'part-body' }, cards));
    return el;
  }
  function card(w) {
    const face = h('button', {
      onpointerenter: () => speakSoon(w),
      class: `face ${prefs.cardKo ? 'open' : ''}`, type: 'button', 'aria-expanded': String(prefs.cardKo),
      onclick: () => { speak(w.word, w.senses[0]?.pos); flip(el, () => face.setAttribute('aria-expanded', String(face.classList.toggle('open')))); },
    }, cardWord(w.word),
    h('span', { class: 'mean' }, w.senses.map((s) => h('span', null, posMark(s.pos) || h('i'), h('span', null, unbroken(s.ko))))));
    const el = h('li', null, face, starButton(progress(w).star, (on) => store.setStar(id, w.id, on)));
    return el;
  }

  // ── 구간별 학습 ── 맨 위 원그래프는 지금 보는 범위 전체, 그 아래는 구간마다 했는지 안 했는지만 보인다.
  const last = store.tests(id)[0];
  /** 한 단계를 여는 링크. at이 없으면 지금 보는 범위 전체를 한다. what은 단어, 유반의어, 예문 가운데 무엇인지 */
  function stageLink(some, at, what, no, cls, content) {
    const due = wordsFor(some, what, no);
    if (!due.length) return h('span');
    // 다 끝나기 전에는 100이 되지 않는다.
    const p = Math.floor((due.filter((w) => store.passed(d, w.id, `${what}${no}`)).length / due.length) * 100);
    const name = [at ? sectionName(at) : scopeOf(d) || '전체', what !== 's' && SUBJECTS[what].name, stagesOf(what)[no - 1], `${p}%`].filter(Boolean).join(' ');
    return h('a', { class: `${cls} ${p === 100 ? 'done' : ''}`, style: `--p:${p}%`, href: `#${learnPath(id, what, no, at)}`, 'aria-label': name, title: name }, content(p));
  }
  // 구간별 카드의 단추는 끝낸 만큼 색을 채운다.
  const stageButton = (some, at, what, no) => stageLink(some, at, what, no, 'fill btn', (p) => [stagesOf(what)[no - 1], p === 100 && icon('check')]);
  const stageRing = (some, at, what, no) => stageLink(some, 0, what, no, 'sum', (p) => [ring(p), h('span', null, stagesOf(what)[no - 1])]);
  const stageMark = (some, at, what, no) => stageLink(some, at, what, no, 'mark', () => h('i', null, icon('check')));
  const usable = words.filter((w) => w.senses.length);
  const subjects = subjectsIn(usable);
  const whatTabs = subjects.length > 1 && segment('공부할 것', subjects.includes(prefs.what) ? prefs.what : 's', subjects.map((k) => [k, SUBJECTS[k].name]), (k) => { setPref('what', k); drawSteps(); fillUp(steps); });
  if (whatTabs) whatTabs.className = 'what-tabs';
  const rows = h('div', { class: 'step-rows' });
  const steps = h('nav', { class: 'steps', 'aria-label': '구간별 학습' }, whatTabs, rows);
  let allRows = false;
  function drawSteps() {
    const what = subjects.includes(prefs.what) ? prefs.what : 's';
    const all = sections(usable, sectionSize()).map((s, i) => ({ words: s.words, no: i + 1 }));
    const list = all.length > 1 ? all.filter((s) => wordsFor(s.words, what, 1).length) : [];
    const row = (name, some, at) => h('div', { class: `step-row ${at ? '' : 'all'}` }, h('b', null, name), [1, 2, 3].map((no) => (at ? stageMark : stageRing)(some, at, what, no)));
    const shown = allRows || list.length <= FEW_ROWS + 1 ? list : list.slice(0, FEW_ROWS);
    rows.replaceChildren(...[row(scopeOf(d) || '전체', usable), ...shown.map((s) => row(sectionName(s.no), s.words, s.no)),
      shown.length < list.length && h('button', { class: 'more', type: 'button', onclick: () => { allRows = true; drawSteps(); rise([...rows.children].slice(FEW_ROWS + 1)); } }, `${list.length - shown.length}개 구간 더 보기`, icon('down'))].filter(Boolean));
  }

  // ── 무엇을 보일지 ── PC에서는 탭 옆에 늘어놓고, 폰에서는 창 하나에 모은다.
  const main = h('div', { class: 'deck-body' });
  const redrawParts = () => { drawParts(); rise(parts.querySelectorAll('.part.open li'), { step: 18 }); };
  const resize = () => { drawParts(); if (!d.isSet) drawSteps(); rise(parts.children); fillUp(steps); fillUp(parts); };
  const filterBar = () => {
    const n = (kind) => words.filter((w) => IS[kind](progress(w))).length;
    return segment('볼 단어', view.filter, [['all', `전체 ${words.length}`], ['star', `북마크 ${n('star')}`], ['wrong', `틀린 단어 ${n('wrong')}`]], (v) => { view.filter = v; redrawList(); });
  };
  // 단어와 뜻은 가려 두고 하나씩 눌러 볼 수 있다. 둘을 한꺼번에 가리지는 않는다.
  const covering = (kind) => [() => view.cover !== kind, (on) => { view.cover = on ? '' : kind; }];
  const showing = (key) => [() => prefs[key], (on) => setPref(key, on)];
  const SHOWN = [['단어', ...covering('word')], ['뜻', ...covering('meaning')], ['유반의어', ...showing('listRel')], ['예문', ...showing('listEx')], ['해석', ...showing('listKo')]];
  const eyes = h('div', { class: 'eyes', role: 'group', 'aria-label': '보이는 것' });
  function drawEyes() {
    eyes.replaceChildren(...SHOWN.map(([name, get, set]) => h('button', { type: 'button', class: 'eye', 'aria-pressed': String(get()), onclick: () => { set(!get()); redrawList(); } }, icon(get() ? 'eye' : 'eyeoff'), name)));
  }
  const listTools = h('div', { class: 'filters pc-only' });
  const cardTools = h('div', { class: 'filters pc-only' }, sizeSelect(resize), h('button', { type: 'button', class: 'eye', 'aria-pressed': String(prefs.cardKo), onclick: (e) => { setPref('cardKo', !prefs.cardKo); e.currentTarget.setAttribute('aria-pressed', String(prefs.cardKo)); e.currentTarget.firstChild.replaceWith(icon(prefs.cardKo ? 'eye' : 'eyeoff')); redrawParts(); } }, icon(prefs.cardKo ? 'eye' : 'eyeoff'), '뜻'));
  const switchRow = (name, on, set) => h('label', { class: 'switch' }, h('span', null, name), h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => set(e.target.checked) }));
  const viewBtn = h('button', { class: 'btn small view-btn', type: 'button', onclick: () => {
    const rows = h('div', { class: 'switches' });
    const draw = () => rows.replaceChildren(...SHOWN.map(([name, get, set]) => switchRow(`${name} 보기`, get(), (on) => { set(on); draw(); redrawList(); })));
    draw();
    popover('보기', prefs.deck === 'cards'
      ? [h('h2', null, '카드 보기'), h('div', { class: 'field' }, h('span', null, '한 구간의 단어 수'), sizeSelect(resize)), switchRow('뜻 보기', prefs.cardKo, (on) => { setPref('cardKo', on); redrawParts(); })]
      : [h('h2', null, '목록 보기'), !d.isSet && filterBar(), rows]);
  } }, icon('gear'), '보기');
  /** 거르거나 가려 둔 것이 있으면 단추에 적어 둔다. */
  const markView = () => {
    const on = prefs.deck !== 'cards' && [{ star: '북마크만', wrong: '틀린 단어만' }[view.filter], { meaning: '뜻 가림', word: '단어 가림' }[view.cover]].filter(Boolean).join(', ');
    viewBtn.lastChild.textContent = on || '보기';
    viewBtn.classList.toggle('on', !!on);
  };
  function redrawList() { drawList(); drawEyes(); markView(); rise(list.children, { y: 12, step: 22 }); }
  function drawBody() {
    const cards = prefs.deck === 'cards';
    listTools.replaceChildren(d.isSet ? '' : filterBar(), eyes);
    listTools.hidden = cards;
    cardTools.hidden = !cards;
    drawEyes();
    cards ? drawParts() : drawList();
    markView();
    main.replaceChildren(cards ? parts : list);
  }
  // 목록과 카드는 화면을 통째로 바꾸는 것이라 거르는 단추들과 떼어 탭으로 둔다.
  const tabs = segment('보여 주는 방식', prefs.deck, [['list', '목록', 'list'], ['cards', '구간별 카드', 'grid']], (v) => {
    setPref('deck', v);
    drawBody();
    rise((v === 'cards' ? parts : list).children);
    fillUp(parts, 120);
  });
  tabs.className = 'view-tabs';

  // ── 여러 단어 고르기 ── 고르는 동안 아래에 할 일이 떠 있다.
  const pickBar = h('div', { class: 'pick-bar', role: 'toolbar', 'aria-label': '고른 단어', hidden: true });
  function startPicking() {
    picked = new Set();
    setPref('deck', 'list');
    refreshPicking();
  }
  function stopPicking() { picked = null; refreshPicking(); }
  function refreshPicking() { drawBody(); el.classList.toggle('picking', !!picked); drawPicked(); if (picked) rise([pickBar], { y: 40 }); }
  function drawPicked() {
    pickBar.hidden = !picked;
    if (!picked) return;
    const all = words.filter((w) => IS[view.filter](progress(w)));
    const some = () => words.filter((w) => picked.has(w.id));
    const n = picked.size;
    const act = (sign, name, run, cls = '') => h('button', { type: 'button', class: cls, disabled: !n, onclick: run }, icon(sign), h('span', null, name));
    const done = (message, undo) => { stopPicking(); toast(message, undo && (() => { undo(); refresh(); })); refresh(); };
    const allOn = n === all.length && n > 0;
    pickBar.replaceChildren(
      h('button', { type: 'button', class: 'pick-all', onclick: () => { picked = new Set(allOn ? [] : all.map((w) => w.id)); drawList(); drawPicked(); } }, h('b', null, `${n}개`), h('span', null, allOn ? '모두 풀기' : '모두 고르기')),
      act('star', '북마크', () => { const on = some().some((w) => !progress(w).star); some().forEach((w) => store.setStar(id, w.id, on)); done(on ? `${n}단어를 북마크했어요.` : `${n}단어의 북마크를 뺐어요.`); }),
      act('copy', '복사', async () => { const to = await chooseDeck('어느 단어장에 복사할까요?'); if (to) { store.copyWords(some(), to.id); done(`${n}단어를 '${to.name}'에 복사했어요.`); } }),
      !d.isSet && act('move', '옮기기', async () => { const to = await chooseDeck('어느 단어장으로 옮길까요?', id); if (to) { store.moveWords(id, new Set(picked), to.id); done(`${n}단어를 '${to.name}' 단어장으로 옮겼어요.`); } }),
      !d.isSet && act('trash', '지우기', () => done(`${n}단어를 지웠어요.`, store.removeWords(id, new Set(picked))), 'danger'),
      h('button', { type: 'button', class: 'pick-close', 'aria-label': '그만 고르기', onclick: stopPicking }, icon('cross')));
  }

  const quick = (items) => h('nav', { class: 'quick', 'aria-label': '바로 가기' }, items.map(([to, sign, name, note]) => h('a', { href: `#/d/${id}/${to}` },
    h('i', null, icon(sign)), h('b', null, name), note && h('small', { class: 'pc-only' }, note))));
  const PAPER = [['print/book', 'print', '단어장 인쇄'], ['print/exam', 'sheet', '시험지']];
  const title = () => (d.isSet ? d.name : editableTitle(d.name, '단어장 이름', (name) => { store.updateDeck(id, { name }); toast('단어장 이름을 바꿨어요.'); refresh(); }));
  const actions = () => (d.isSet
    ? [['choose', '여러 단어 고르기', startPicking], ['save', '엑셀로 저장', () => exportDeck(d)]]
    : deckItems(store.deck(id), [['plus', '단어 추가', () => go(`/d/${id}/edit/new`)], ['sheet', '엑셀에서 단어 더 넣기', () => go(`/import/${id}`)], d.words.length > 0 && ['choose', '여러 단어 고르기', startPicking]]));

  if (!d.isSet) drawSteps();
  drawBody();
  prepareSpeech(words);
  const [emptyTitle, about, startName, startStage] = ABOUT[id] || ['아직 단어가 없어요', '하나씩 쓰거나, 엑셀 파일에서 한꺼번에 넣을 수 있어요.'];
  const el = h('div', null,
    topbar(title(), !d.isSet && store.folderOf(d) ? `/f/${d.folder}` : '/', searchButton(), settingsButton(), d.words.length > 0 || !d.isSet ? menuButton(d.name, actions) : null),
    !d.words.length ? h('main', { class: 'page' }, !d.isSet && h('div', { class: 'page-title' }, h('h1', null, title())),
      h('section', { class: 'welcome' }, d.isSet ? icon({ _due: 'replay', _wrong: 'cross', _star: 'star' }[id]) : pocket(0), h('h2', null, emptyTitle), h('p', null, about),
        d.isSet ? h('a', { class: 'btn plain', href: '#/' }, '홈으로')
          : h('div', { class: 'row' }, h('a', { class: 'btn primary', href: `#/d/${id}/edit/new` }, '단어 쓰기'), h('a', { class: 'btn plain', href: `#/import/${id}` }, '엑셀에서 넣기'))))
      : h('main', { class: 'page deck' },
        h('div', { class: 'page-title' }, h('h1', null, title()), d.isSet && h('p', null, about)),
        h('aside', { class: 'deck-side card' },
          groups.length > 1 && rangePicker(d, groups),
          d.isSet ? [h('a', { class: 'btn primary set-start', href: `#/d/${id}/learn/${startStage}` }, `${words.length}단어 ${startName}`),
            quick([['cards', 'deck', '플래시카드'], ['test', 'check', '테스트'], ...PAPER])]
            : [steps, quick([['cards', 'deck', '플래시카드'], ['test', 'check', '테스트', last && `최근 ${last.right}/${last.total}`], ...PAPER])]),
        h('section', { class: 'deck-main' },
          h('div', { class: 'view-bar' }, tabs, listTools, cardTools, viewBtn),
          main,
          !d.isSet && h('a', { class: 'btn plain add', href: `#/d/${id}/edit/new` }, icon('plus'), '단어 추가'))),
    pickBar);
  if (spot) setTimeout(() => {
    const li = list.querySelector(`[data-w="${spot.id}"]`);
    if (!li) return;
    li.scrollIntoView({ block: 'center' });
    play(li, [{ backgroundColor: 'var(--blue-tint-2)' }, { backgroundColor: 'transparent' }], { ms: 1800, ease: 'ease-in' });
  });
  return el;
}
deckView.live = true;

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
  if (groups.length <= 3 && !d.isSet) return segment('범위', scopeOf(d), [['', '전체'], ...groups.map((g) => [g, g])], pick);
  const count = (g) => d.words.filter((w) => w.group === g).length;
  return h('select', { 'aria-label': '범위', onchange: (e) => pick(e.target.value) },
    h('option', { value: '' }, `전체 (${d.words.length}단어)`),
    groups.map((g) => h('option', { value: g, selected: g === scopeOf(d) }, `${g} (${count(g)}단어)`)));
}

export const missing = () => h('div', null, topbar('단어장', '/'),
  h('main', { class: 'page' }, h('section', { class: 'welcome' }, icon('deck'), h('h2', null, '단어장을 찾을 수 없어요'),
    h('p', null, '다른 기기에서 지웠을 수 있어요.'), h('a', { class: 'btn plain', href: '#/' }, '홈으로'))));
