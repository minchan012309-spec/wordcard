import { h, icon, topbar, go, askName, toast, refresh, segment, prefs, setPref } from '../ui.js';
import * as store from '../store.js';
import { briefMeaning } from '../word.js';
import { groupsOf, setScope } from '../scope.js';
import { slide, rise } from '../motion.js';
import { sampleName, sampleWords } from '../sample.js';
import { manageDeck, manageFolder, removeFolder } from './manage.js';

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
    store.updateDeck(id, { folder: folderId });
    toast(`'${label}'(으)로 옮겼어요.`);
    refresh();
  },
});
const deckMenu = (d) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${d.name} 관리`, onclick: () => manageDeck(d) }, icon('more'));
const folderMenu = (f) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${f.name} 폴더 관리`, onclick: () => manageFolder(f) }, icon('more'));
const decksIn = (folderId) => store.decks().filter((d) => store.folderOf(d) === folderId);

// ── 기본 ───────────────────────────────────────────────────

const deckRow = (d) => h('li', { class: 'deck-row', ...draggable(d) },
  h('a', { href: `#/d/${d.id}`, draggable: 'false' },
    h('span', { class: 'deck-name' }, d.name), h('span', { class: 'deck-count' }, `${d.words.length}단어`), percentBar(percentOf(d))),
  deckMenu(d));

const gridView = (folders, decks, empty) => [
  folders.length > 0 && h('ul', { class: 'folders' }, folders.map((f) => h('li', null,
    h('a', { href: `#/f/${f.id}`, ...dropTarget(f.id, f.name) }, icon('folder'),
      h('span', { class: 'deck-name' }, f.name),
      h('span', { class: 'deck-count' }, `${decksIn(f.id).length}개`))))),
  decks.length > 0 ? h('ul', { class: 'deck-list' }, decks.map(deckRow)) : h('p', { class: 'hint center' }, empty),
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
  }, icon('next'), icon('folder'), h('span', { class: 'deck-name' }, f.name), h('span', { class: 'deck-count' }, `${decks.length}개`));
  return h('li', null, h('div', { class: 'line-row' }, fold, folderMenu(f)), inside);
}
const listView = (folders, decks, empty) => (folders.length || decks.length
  ? h('ul', { class: 'lines' }, folders.map(folderLine), decks.map(deckLine))
  : h('p', { class: 'hint center' }, empty));

// ── 계층 ── 고른 것의 안쪽이 오른쪽 칸에 이어서 열린다. 폴더 → 단어장 → Day → 단어

const at = { folder: '', deck: '', group: null };
function columnsView(root) {
  const el = h('div', { class: 'finder' });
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
    }, mark && icon(mark), h('span', { class: 'deck-name' }, name), note && h('span', { class: 'deck-count' }, note), icon('next'));
    return h('li', { class: 'col-row' }, btn, menu);
  }
  const deckItem = (i) => (d) => row({
    i, mark: 'deck', name: d.name, note: String(d.words.length), chosen: at.deck === d.id, menu: deckMenu(d), props: draggable(d),
    choose: () => { at.deck = d.id; at.group = null; if (!store.folderOf(d)) at.folder = ''; }, inner: () => deckColumn(i + 1, d), dbl: () => go(`/d/${d.id}`),
  });
  const folderItem = (i) => (f) => row({
    i, mark: 'folder', name: f.name, note: String(decksIn(f.id).length), chosen: at.folder === f.id, menu: folderMenu(f), props: dropTarget(f.id, f.name),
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

export function home(folderId = '') {
  const folder = folderId && store.folder(folderId);
  if (folderId && !folder) { go('/'); return h('div'); }
  const all = store.decks();
  const folders = folderId ? [] : store.folders();
  const newFolder = async () => {
    const name = await askName('새 폴더 이름', '', '만들기');
    if (name) { store.createFolder(name); refresh(); }
  };
  const rename = async () => {
    const name = await askName('폴더 이름', folder.name, '저장');
    if (name && name !== folder.name) { store.updateFolder(folderId, { name }); refresh(); }
  };
  const remove = async () => { if (await removeFolder(folder)) go('/'); };
  const sample = () => go(`/d/${store.createDeck(sampleName, sampleWords).id}`);

  const empty = folderId ? '이 폴더는 비어 있어요. 단어장의 관리 메뉴에서 폴더를 고르면 여기로 옮겨집니다.' : '폴더에 넣지 않은 단어장이 없어요.';
  const shelf = h('div', { class: 'shelf' });
  const draw = () => shelf.replaceChildren(...[prefs.home === 'columns' ? columnsView(folderId)
    : (prefs.home === 'list' ? listView : gridView)(folders, decksIn(folderId), empty)].flat().filter(Boolean));
  draw();

  return h('div', null,
    topbar(folder ? folder.name : '내 단어장', folder ? '/' : null,
      folder && [h('button', { class: 'text-btn', type: 'button', onclick: rename }, '이름 변경'), h('button', { class: 'text-btn', type: 'button', onclick: remove }, '지우기')]),
    h('main', { class: 'page' },
      all.length === 0 && !folders.length
        ? h('section', { class: 'empty' },
          h('h2', null, '아직 단어장이 없어요'),
          h('p', null, '엑셀 파일을 이 화면에 끌어다 놓거나, 단어장 추가를 눌러 시작하세요.'),
          h('div', { class: 'row' },
            h('a', { class: 'btn primary', href: '#/import' }, '단어장 추가'),
            h('button', { class: 'btn', type: 'button', onclick: sample }, '예시로 둘러보기')))
        : [
          h('div', { class: 'row home-actions' },
            h('a', { class: 'btn primary', href: `#/import${folderId ? `/${folderId}` : ''}` }, icon('plus'), '단어장 추가'),
            !folderId && h('button', { class: 'btn', type: 'button', onclick: newFolder }, icon('folder'), '새 폴더'),
            segment('보는 방식', prefs.home, [['grid', '기본'], ['columns', '계층'], ['list', '리스트']], (v) => {
              setPref('home', v);
              draw();
              rise(shelf.querySelectorAll('.folders > li, .deck-row, .lines > li, .col'), { step: 24 });
            })),
          shelf,
        ]));
}
home.live = true;
