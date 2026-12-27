import { h, go, ask, askName, toast, refresh, icon } from '../ui.js';
import * as store from '../store.js';
import { TEMPLATE_COLUMNS } from '../importer.js';
import { formatSenses, formatRelated, formatExamples, formatExamplesKo, formatLevel } from '../word.js';

/** 폴더 고르기. 이름을 쓰고 체크 버튼이나 엔터를 누르면 폴더가 바로 만들어지고 골라진다. */
export function folderPicker(current = '') {
  const select = h('select', { 'aria-label': '폴더' });
  const none = h('p', { class: 'no-folder' }, '폴더가 없습니다');
  const name = h('input', {
    type: 'text', maxlength: '60', placeholder: '새 폴더 이름', 'aria-label': '새 폴더 이름',
    onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); create(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); show(false); }
    },
  });
  const making = h('div', { class: 'new-folder' }, name,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '폴더 만들기', onclick: create }, icon('check')));
  const add = h('button', { class: 'text-btn', type: 'button', onclick: () => { show(making.hidden); if (!making.hidden) name.focus(); } });

  function show(typing) {
    const list = store.folders();
    making.hidden = !typing;
    select.hidden = typing || !list.length;
    none.hidden = typing || !!list.length;
    add.textContent = typing ? '취소' : '새 폴더 만들기';
    if (!typing) name.value = '';
    select.replaceChildren(h('option', { value: '' }, '폴더 없음'),
      ...list.map((f) => h('option', { value: f.id, selected: f.id === current }, f.name)));
  }
  function create() {
    const text = name.value.trim();
    if (!text) { name.focus(); return; }
    // 같은 이름의 폴더가 있으면 그 폴더를 고른다.
    current = (store.folders().find((f) => f.name === text) || store.createFolder(text)).id;
    show(false);
  }
  select.addEventListener('change', () => { current = select.value; });
  show(false);
  return {
    el: h('div', { class: 'field' }, h('div', { class: 'folder-head' }, h('span', null, '폴더'), add), select, none, making),
    value: () => {
      if (name.value.trim()) create();
      return select.value;
    },
  };
}

/** 폴더만 지운다. 안에 있던 단어장은 폴더 밖으로 나온다. */
function removeFolder(f) {
  const n = store.decks().filter((d) => store.folderOf(d) === f.id).length;
  store.deleteFolder(f.id);
  toast(n ? `폴더를 지웠어요. 단어장 ${n}개는 밖으로 나왔어요.` : '폴더를 지웠어요.', () => { store.updateFolder(f.id, { deleted: false, name: f.name }); refresh(); });
  location.hash === '#/' ? refresh() : go('/');
}
export const folderItems = (f) => [
  ['edit', '이름 바꾸기', async () => { const name = await askName('폴더 이름', f.name, '저장'); if (name && name !== f.name) { store.updateFolder(f.id, { name }); refresh(); } }],
  ['trash', '폴더 지우기', () => removeFolder(f), true],
];

/** 이름과 폴더를 고치는 창 */
function editDeck(d) {
  const name = h('input', { type: 'text', value: d.name, maxlength: '60', required: true });
  const folder = folderPicker(store.folderOf(d));
  const dialog = h('dialog', { class: 'dialog', 'aria-label': '이름·폴더 바꾸기', onclose: () => dialog.remove() },
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        dialog.close();
        const change = { name: name.value.trim() || d.name, folder: folder.value() };
        if (change.name !== d.name || change.folder !== store.folderOf(d)) store.updateDeck(d.id, change);
        refresh();
      },
    },
    h('label', { class: 'field' }, h('span', null, '단어장 이름'), name), folder.el,
    h('div', { class: 'row end' }, h('button', { class: 'btn plain', type: 'button', onclick: () => dialog.close() }, '취소'), h('button', { class: 'btn primary' }, '저장'))));
  document.body.append(dialog);
  dialog.showModal();
}
async function removeDeck(d) {
  if (!await ask(`'${d.name}' 단어장을 지울까요? 연동된 다른 기기에서도 사라져요.`, '지우기')) return;
  store.deleteDeck(d.id);
  toast('단어장을 지웠어요.', () => { store.updateDeck(d.id, { deleted: false, name: d.name, words: d.words }); refresh(); });
  /^#\/($|f\/)/.test(location.hash) ? refresh() : go('/');
}
async function resetDeck(d) {
  if (!await ask('암기, 리콜, 스펠 진도를 처음으로 되돌릴까요? 북마크와 테스트 점수는 남아요.', '되돌리기')) return;
  store.resetStages(d.id, d.words.map((w) => w.id));
  refresh();
}
/** 단어장에서 할 수 있는 일. more는 단어장 화면에만 있는 일 */
export const deckItems = (d, more = []) => [
  ['edit', '이름·폴더 바꾸기', () => editDeck(d)],
  ...more,
  ['copy', '똑같이 하나 더 만들기', () => { store.createDeck(`${d.name} 사본`.slice(0, 60), d.words, store.folderOf(d)); toast('단어장을 복제했어요.'); go('/'); refresh(); }],
  ['save', '엑셀로 저장', () => exportDeck(d)],
  ['replay', '학습 진도 되돌리기', () => resetDeck(d)],
  ['trash', '단어장 지우기', () => removeDeck(d), true],
];

/** 단어장 하나를 고르는 창. 그 자리에서 새로 만들 수도 있다. 닫으면 null. */
export function chooseDeck(title, except) {
  return new Promise((resolve) => {
    let made = null;
    const pick = (make) => async () => { made = await make(); if (made) dialog.close(); };
    const rows = store.decks().filter((d) => d.id !== except).map((d) => h('button', { type: 'button', onclick: pick(() => d) }, icon('deck'), h('span', null, d.name), h('small', null, `${d.words.length}단어`)));
    const dialog = h('dialog', { class: 'dialog', 'aria-label': title, onclose: () => { dialog.remove(); resolve(made); }, onclick: (e) => { if (e.target === dialog) dialog.close(); } },
      h('h2', null, title),
      h('div', { class: 'menu tall' }, h('button', { type: 'button', onclick: pick(async () => { const name = await askName('새 단어장 이름', '', '만들기'); return name && store.createDeck(name, []); }) }, icon('plus'), '새 단어장'), rows));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** 양식과 같은 열로 내보낸다. 가져오기가 그대로 다시 읽을 수 있다. */
export async function exportDeck(d) {
  try {
    const { writeExcel } = await import('../../vendor/excel.js');
    const cell = (value) => (value ? { value, type: String, wrap: true, alignVertical: 'center' } : null);
    const widths = [9, 8.5, 17, 28, 24, 16, 50, 44, 34, 32];
    const blob = await writeExcel([
      TEMPLATE_COLUMNS.map((value) => ({ value, type: String, fontWeight: 'bold', textColor: '#ffffff', backgroundColor: '#334155', align: 'center' })),
      ...d.words.map((w) => [w.group, formatLevel(w.level), w.word, formatSenses(w),
        formatRelated(w, 'syn'), formatRelated(w, 'ant'), formatExamples(w), formatExamplesKo(w), w.derived, w.origin].map(cell)),
    ], { columns: widths.map((width) => ({ width })), stickyRowsCount: 1 }).toBlob();
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: `${d.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || '단어장'}.xlsx` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (err) {
    console.error(err);
    toast('엑셀 파일을 만들지 못했어요.');
  }
}
