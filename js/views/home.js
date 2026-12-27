import { h, icon, topbar, go, askName, toast, refresh, segment, prefs, setPref, ring, pocket, menuButton, editableTitle } from '../ui.js';
import * as store from '../store.js';
import { briefMeaning } from '../word.js';
import { groupsOf, scopeOf, setScope, sections, sectionName, sectionSize, shortRange } from '../scope.js';
import { dayOf, weekOf, streakOf } from '../review.js';
import { stagesOf, SUBJECTS, wordsFor, learnPath } from '../course.js';
import { slide, rise } from '../motion.js';
import { sampleName, sampleWords } from '../sample.js';
import { deckItems, folderItems } from './manage.js';
import { searchButton } from './search.js';
import { settingsButton } from './settings.js';

/** 암기, 리콜, 스펠을 합쳐 얼마나 끝냈는지 */
export function percentOf(d, words) {
  const n = store.stageCounts(d, words);
  return n.total ? Math.floor(((n.s1 + n.s2 + n.s3) / (n.total * 3)) * 100) : 0;
}
const percentBar = (value) => h('span', { class: 'done-bar', role: 'img', 'aria-label': `학습 ${value}%` }, h('i', null, h('b', { style: `width:${value}%` })), h('em', null, `${value}%`));

const DRAG = 'application/x-wordcard-deck';
const draggable = (d) => ({ draggable: 'true', ondragstart: (e) => { e.dataTransfer.setData(DRAG, d.id); e.dataTransfer.effectAllowed = 'move'; } });
/** 단어장을 폴더 위로 끌어다 놓으면 옮긴다. */
const dropTarget = (folderId, label) => ({
  ondragover: (e) => {
    if (!e.dataTransfer.types.includes(DRAG)) return;
    e.preventDefault();
    e.currentTarget.classList.add('over');
  },
  ondragleave: (e) => e.currentTarget.classList.remove('over'),
  ondrop: (e) => {
    const id = e.dataTransfer.getData(DRAG);
    if (!id) return;
    e.preventDefault();
    const from = store.deck(id)?.folder || '';
    store.updateDeck(id, { folder: folderId });
    toast(`'${label}' 폴더로 옮겼어요.`, () => { store.updateDeck(id, { folder: from }); refresh(); });
    refresh();
  },
});
const deckMenu = (d) => menuButton(d.name, () => deckItems(d));
const folderMenu = (f) => menuButton(f.name, () => folderItems(f));
/** 마지막으로 공부한 시각 */
const studiedAt = (d) => Math.max(0, ...d.words.map((w) => store.wordProgress(d.id, w.id).at || 0));
const byName = (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true });
function sorted(decks) {
  if (prefs.sort === 'name') return decks.sort(byName);
  if (prefs.sort !== 'recent') return decks;   // 저장소가 새로 만든 순서로 준다
  const at = new Map(decks.map((d) => [d, studiedAt(d) || d.createdAt]));
  return decks.sort((a, b) => at.get(b) - at.get(a));
}
const decksIn = (folderId) => sorted(store.decks().filter((d) => store.folderOf(d) === folderId));

// ── 오늘 할 것 ── 이어서 하기, 다시 볼 단어, 이번 주

/** 가장 최근에 공부한 단어장에서 아직 안 끝난 첫 구간과 단계. 단어를 모두 끝내면 유반의어, 예문으로 간다. 다 끝냈으면 stage가 없다. */
function nextStep() {
  const decks = store.decks().filter((d) => d.words.some((w) => w.senses.length)).map((d) => ({ d, at: studiedAt(d) })).sort((a, b) => b.at - a.at);
  for (const { d, at } of decks) {
    const now = scopeOf(d);
    for (const what of Object.keys(SUBJECTS)) for (const group of [now, ...(now ? groupsOf(d).filter((g) => g !== now) : [])]) {
      const list = sections(d.words.filter((w) => w.senses.length && (!group || w.group === group)), sectionSize());
      for (const [i, s] of list.entries()) for (const stage of [1, 2, 3]) {
        if (wordsFor(s.words, what, stage).some((w) => !store.passed(d, w.id, `${what}${stage}`))) return { d, at, group, what, stage, no: i + 1, name: list.length > 1 && sectionName(i + 1) };
      }
    }
  }
  return decks[0] && { d: decks[0].d };
}
function goOn() {
  const step = nextStep();
  if (!step) return null;
  const { d, stage } = step;
  const open = () => {
    if (!stage) { go(`/d/${d.id}/test`); return; }
    setScope(d, step.group);
    go(learnPath(d.id, step.what, stage, step.no));
  };
  return h('section', { class: 'card go-on' }, ring(percentOf(d)),
    h('div', null, h('h2', null, h('a', { href: `#/d/${d.id}` }, d.name)),
      h('p', null, stage ? [step.group, step.name, step.what !== 's' && SUBJECTS[step.what].name, stagesOf(step.what)[stage - 1]].filter(Boolean).join(' ') : '3단계를 모두 끝냈어요')),
    h('button', { class: 'btn primary', type: 'button', onclick: open }, !stage ? '테스트' : step.at ? '이어서 하기' : '시작하기'));
}
function again() {
  const n = store.setCounts();
  const row = (id, sign) => h(n[id] ? 'a' : 'span', { class: 'again-row', href: n[id] ? `#/d/${id}` : null }, icon(sign), h('span', null, store.SETS[id]), h('b', null, n[id]), icon('next'));
  return h('section', { class: 'card again', 'aria-label': '다시 볼 단어' }, row('_due', 'replay'), row('_wrong', 'cross'), row('_star', 'star'));
}
function week() {
  const today = dayOf(Date.now());
  const days = store.studyDays();
  const streak = streakOf(days, today);
  const n = days.get(today) || 0;
  return h('section', { class: 'card week' },
    h('h2', null, streak > 1 ? `${streak}일째 공부하고 있어요` : n ? '오늘 공부를 시작했어요' : '이번 주'),
    h('p', null, n ? `오늘 ${n}단어` : '오늘은 아직 안 했어요'),
    h('ol', null, weekOf(today).map((day, i) => h('li', {
      class: `${days.has(day) ? 'done' : ''} ${day === today ? 'today' : ''} ${day > today ? 'later' : ''}`, title: days.has(day) ? `${days.get(day)}단어` : null,
    }, h('i', null, icon('check')), h('span', null, '월화수목금토일'[i])))));
}

// ── 기본 ───────────────────────────────────────────────────

const about = (d) => { const g = groupsOf(d); return [`${d.words.length}단어`, g.length > 1 && shortRange(g, g)].filter(Boolean).join(', '); };
const deckTile = (d) => h('li', { class: 'card tile deck-row', ...draggable(d) },
  h('a', { href: `#/d/${d.id}`, draggable: 'false' }, ring(percentOf(d)), h('span', null, h('b', { class: 'deck-name' }, d.name), h('small', null, about(d)))),
  deckMenu(d));
const folderTile = (f) => { const n = decksIn(f.id).length; return h('li', { class: 'card tile folder-row' },
  h('a', { href: `#/f/${f.id}`, ...dropTarget(f.id, f.name) }, pocket(n), h('span', null, h('b', { class: 'deck-name' }, f.name), h('small', null, n ? `단어장 ${n}개` : '비어 있어요'))),
  folderMenu(f)); };
const gridView = (folders, decks, empty) => [
  folders.length + decks.length > 0 && h('ul', { class: 'tiles' }, folders.map(folderTile), decks.map(deckTile)),
  !decks.length && !folders.length && h('p', { class: 'nothing' }, empty),
];

// ── 리스트 ── 한 줄에 하나씩. 폴더는 그 자리에서 펼친다.

const unfolded = new Set();
const deckLine = (d) => h('li', { class: 'line-row', ...draggable(d) },
  h('a', { class: 'line', href: `#/d/${d.id}`, draggable: 'false' }, icon('deck'),
    h('span', { class: 'deck-name' }, d.name), h('span', { class: 'deck-count' }, `${d.words.length}단어`), percentBar(percentOf(d))),
  deckMenu(d));
function folderLine(f) {
  const decks = decksIn(f.id);
  const inside = h('ul', { class: 'lines inside', hidden: !unfolded.has(f.id) }, decks.length ? decks.map(deckLine) : h('li', { class: 'hint' }, '비어 있어요'));
  const fold = h('button', {
    class: 'line', type: 'button', 'aria-expanded': String(unfolded.has(f.id)), ...dropTarget(f.id, f.name),
    onclick: () => {
      const on = inside.hidden;
      on ? unfolded.add(f.id) : unfolded.delete(f.id);
      inside.hidden = !on;
      fold.setAttribute('aria-expanded', String(on));
      if (on) rise(inside.children, { y: -10, step: 24 });
    },
  }, icon('next'), pocket(decks.length), h('span', { class: 'deck-name' }, f.name), h('span', { class: 'deck-count' }, `${decks.length}개`));
  return h('li', null, h('div', { class: 'line-row' }, fold, folderMenu(f)), inside);
}
const listView = (folders, decks, empty) => (folders.length || decks.length
  ? h('ul', { class: 'card lines' }, folders.map(folderLine), decks.map(deckLine))
  : h('p', { class: 'nothing' }, empty));

// ── 계층 ── 고른 것의 안쪽이 오른쪽 칸에 이어서 열린다. 폴더 → 단어장 → Day → 단어

const at = { folder: '', deck: '', group: null };
function columnsView(root) {
  const el = h('div', { class: 'card finder' });
  /** 왼쪽에서 i번째 칸까지만 남기고 그 오른쪽에 새 칸을 연다. */
  const open = (i, col) => {
    while (el.children.length > i) el.lastChild.remove();
    if (!col) return;
    el.append(col);
    slide(col, -24, { ms: 340 });
    el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
  };
  const column = (label, rows, head) => h('section', { class: 'col', 'aria-label': label }, head, h('ul', null, rows.length ? rows : h('li', { class: 'hint' }, '비어 있어요')));
  /** 칸 안의 한 줄. inner는 이 줄을 골랐을 때 오른쪽에 열 칸을 만든다. */
  function row({ i, mark, name, note, chosen, choose, inner, menu, props, dbl }) {
    const btn = h('button', {
      type: 'button', class: 'col-item', 'aria-current': chosen ? 'true' : null, ...props, ondblclick: dbl,
      onclick: () => {
        btn.closest('ul').querySelector('[aria-current]')?.removeAttribute('aria-current');
        btn.setAttribute('aria-current', 'true');
        choose();
        open(i + 1, inner());
      },
    }, mark, h('span', { class: 'deck-name' }, name), note && h('span', { class: 'deck-count' }, note), icon('next'));
    return h('li', { class: 'col-row' }, btn, menu);
  }
  const deckItem = (i) => (d) => row({
    i, mark: icon('deck'), name: d.name, note: String(d.words.length), chosen: at.deck === d.id, menu: deckMenu(d), props: draggable(d),
    choose: () => { at.deck = d.id; at.group = null; if (!store.folderOf(d)) at.folder = ''; }, inner: () => deckColumn(i + 1, d), dbl: () => go(`/d/${d.id}`),
  });
  const folderItem = (i) => (f) => row({
    i, mark: pocket(decksIn(f.id).length), name: f.name, note: String(decksIn(f.id).length), chosen: at.folder === f.id, menu: folderMenu(f), props: dropTarget(f.id, f.name),
    choose: () => { Object.assign(at, { folder: f.id, deck: '', group: null }); }, inner: () => folderColumn(i + 1, f),
  });
  const folderColumn = (i, f) => column(f.name, decksIn(f.id).map(deckItem(i)));
  const deckColumn = (i, d) => {
    const groups = groupsOf(d);
    if (groups.length < 2) return wordColumn(d, '');
    const item = (g) => row({
      i, name: g || '전체', note: String(g ? d.words.filter((w) => w.group === g).length : d.words.length), chosen: at.group === g,
      choose: () => { at.group = g; }, inner: () => wordColumn(d, g), dbl: () => start(d, g),
    });
    return column(d.name, ['', ...groups].map(item));
  };
  const start = (d, g) => { setScope(d, g); go(`/d/${d.id}`); };
  const wordColumn = (d, g) => {
    const words = g ? d.words.filter((w) => w.group === g) : d.words;
    const col = column(`${d.name} 단어`, words.map((w) => h('li', { class: 'col-word' }, h('b', null, w.word), h('span', null, briefMeaning(w)))),
      h('header', null, h('h2', null, d.name), h('p', null, [g, `${words.length}단어`].filter(Boolean).join(', ')), percentBar(percentOf(d, words)),
        h('button', { class: 'btn primary', type: 'button', onclick: () => start(d, g) }, '열기')));
    col.classList.add('last');
    return col;
  };
  // 보던 곳까지 다시 연다.
  const cols = [root ? folderColumn(0, store.folder(root)) : column('내 단어장', [...store.folders().map(folderItem(0)), ...decksIn('').map(deckItem(0))])];
  const folder = !root && at.folder && store.folder(at.folder);
  if (folder) cols.push(folderColumn(1, folder));
  const deck = at.deck && store.deck(at.deck);
  if (deck && store.folderOf(deck) === (root || (folder ? folder.id : ''))) {
    cols.push(deckColumn(cols.length, deck));
    if (at.group !== null && groupsOf(deck).length > 1) cols.push(wordColumn(deck, at.group));
  }
  el.append(...cols);
  return el;
}

// ── 화면 ───────────────────────────────────────────────────

const sortRow = () => h('div', { class: 'field' }, h('span', null, '단어장 순서'),
  segment('단어장 순서', prefs.sort, [['new', '새로 만든 순'], ['recent', '최근 공부한 순'], ['name', '이름순']], (v) => { setPref('sort', v); refresh(); }));

const welcome = () => h('section', { class: 'welcome' }, pocket(2),
  h('h2', null, '단어장을 하나 넣어 볼까요?'),
  h('p', null, '학원 단어장을 엑셀로 바꿔 올리면 외우기, 테스트, 인쇄까지 바로 할 수 있어요.'),
  h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/import' }, '단어장 추가'),
    h('button', { class: 'btn plain', type: 'button', onclick: () => go(`/d/${store.createDeck(sampleName, sampleWords).id}`) }, '예시로 둘러보기')));

export function home(folderId = '') {
  const folder = folderId && store.folder(folderId);
  if (folderId && !folder) { go('/'); return h('div'); }
  const folders = folderId ? [] : store.folders();
  const newFolder = async () => {
    const name = await askName('새 폴더 이름', '', '만들기');
    if (name) { store.createFolder(name); refresh(); }
  };
  const inside = decksIn(folderId);
  const empty = folderId ? '비어 있는 폴더예요. 단어장 메뉴의 이름·폴더 바꾸기에서 여기로 옮길 수 있어요.' : '폴더에 넣지 않은 단어장이 없어요.';
  const shelf = h('div', { class: 'shelf' });
  const draw = () => shelf.replaceChildren(...[prefs.home === 'columns' ? columnsView(folderId)
    : (prefs.home === 'list' ? listView : gridView)(folders, inside, empty)].flat().filter(Boolean));
  draw();
  const tools = [searchButton(), settingsButton(sortRow), folder && menuButton(folder.name, () => folderItems(folder))];
  const bar = folder ? topbar(editableTitle(folder.name, '폴더 이름', (name) => store.updateFolder(folderId, { name })), '/', tools)
    : topbar([h('img', { src: 'icons/icon.svg', alt: '', width: '30', height: '30' }), 'SSOK'], null, tools);
  bar.classList.toggle('brand', !folder);
  if (!folder && !store.decks().length && !folders.length) return h('div', null, bar, h('main', { class: 'page home' }, welcome()));

  return h('div', null, bar,
    h('main', { class: 'page home' },
      !folder && store.decks().length > 0 && h('div', { class: 'home-top' }, goOn(), again(), week()),
      h('div', { class: 'shelf-head' },
        h('h2', null, folder ? `단어장 ${inside.length}개` : '내 단어장'),
        segment('보는 방식', prefs.home, [['grid', h('span', null, '기본'), 'grid'], ['columns', h('span', null, '계층'), 'columns'], ['list', h('span', null, '리스트'), 'list']], (v) => {
          setPref('home', v);
          draw();
          rise(shelf.querySelectorAll('.tile, .lines > li, .col'), { step: 24 });
        }),
        !folder && h('button', { class: 'btn plain', type: 'button', 'aria-label': '새 폴더', onclick: newFolder }, icon('folder'), h('span', null, '새 폴더')),
        h('a', { class: 'btn primary', href: `#/import${folderId ? `/${folderId}` : ''}`, 'aria-label': '단어장 추가' }, icon('plus'), h('span', null, '단어장 추가'))),
      shelf));
}
home.live = true;
