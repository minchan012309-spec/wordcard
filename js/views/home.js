import { h, icon, topbar, go, ask, askName, toast, refresh } from '../ui.js';
import * as store from '../store.js';
import { state } from '../sync.js';
import { sampleName, sampleWords } from '../sample.js';
import { manageDeck } from './manage.js';

export const syncLabel = () => ({
  off: '이 기기에만 저장', loading: '연결 중', signedout: '로그인 안 됨',
  syncing: '동기화 중', synced: '동기화됨', offline: '오프라인', error: '동기화 오류',
}[state().status]);

export function stageBar(d) {
  const n = store.stageCounts(d);
  return h('span', { class: 'stage-bar', role: 'img', 'aria-label': `암기 ${n.s1}, 리콜 ${n.s2}, 스펠 ${n.s3}, 전체 ${n.total}` },
    ['s1', 's2', 's3'].map((s) => h('i', null, h('b', { style: `width:${n.total ? (n[s] / n.total) * 100 : 0}%` }))));
}

const DRAG = 'application/x-wordcard-deck';
const deckRow = (d) => h('li', {
  class: 'deck-row', draggable: 'true',
  ondragstart: (e) => { e.dataTransfer.setData(DRAG, d.id); e.dataTransfer.effectAllowed = 'move'; },
},
h('a', { href: `#/d/${d.id}`, draggable: 'false' },
  h('span', { class: 'deck-name' }, d.name),
  h('span', { class: 'deck-count' }, `${d.words.length}단어`),
  stageBar(d)),
h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${d.name} 관리`, onclick: () => manageDeck(d) }, icon('more')));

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

export function home(folderId = '') {
  const folder = folderId && store.folder(folderId);
  if (folderId && !folder) { go('/'); return h('div'); }
  const all = store.decks();
  const decks = all.filter((d) => store.folderOf(d) === folderId);
  const folders = folderId ? [] : store.folders();
  const newFolder = async () => {
    const name = await askName('새 폴더 이름', '', '만들기');
    if (name) { store.createFolder(name); refresh(); }
  };
  const rename = async () => {
    const name = await askName('폴더 이름', folder.name, '저장');
    if (name && name !== folder.name) { store.updateFolder(folderId, { name }); refresh(); }
  };
  const remove = async () => {
    if (!await ask(`'${folder.name}' 폴더를 지울까요? 안에 있는 단어장 ${decks.length}개는 지워지지 않고 폴더 밖으로 나옵니다.`, '폴더 지우기', { danger: true })) return;
    store.deleteFolder(folderId);
    go('/');
  };
  const sample = () => go(`/d/${store.createDeck(sampleName, sampleWords).id}`);

  return h('div', null,
    topbar(folder ? folder.name : '내 단어장', folder ? '/' : null,
      folder ? [h('button', { class: 'text-btn', type: 'button', onclick: rename }, '이름 변경'), h('button', { class: 'text-btn ', type: 'button', onclick: remove }, '지우기')]
        : [h('a', { class: 'sync-chip', href: '#/settings', 'data-status': state().status }, syncLabel()),
          h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': '설정' }, icon('gear'))]),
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
            !folderId && h('button', { class: 'btn', type: 'button', onclick: newFolder }, icon('folder'), '새 폴더')),
          folders.length > 0 && h('ul', { class: 'folders' }, folders.map((f) => h('li', null,
            h('a', { href: `#/f/${f.id}`, ...dropTarget(f.id, f.name) }, icon('folder'),
              h('span', { class: 'deck-name' }, f.name),
              h('span', { class: 'deck-count' }, `${all.filter((d) => d.folder === f.id).length}개`))))),
          decks.length > 0 ? h('ul', { class: 'deck-list' }, decks.map(deckRow))
            : h('p', { class: 'hint center' }, folderId ? '이 폴더는 비어 있어요. 단어장의 관리 메뉴에서 폴더를 고르면 여기로 옮겨집니다.' : '폴더에 넣지 않은 단어장이 없어요.'),
        ]));
}
home.live = true;
