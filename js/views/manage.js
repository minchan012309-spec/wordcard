import { h, go, ask, toast, refresh, icon } from '../ui.js';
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

export async function removeFolder(f) {
  const n = store.decks().filter((d) => store.folderOf(d) === f.id).length;
  if (!await ask(`'${f.name}' 폴더를 지울까요?${n ? ` 안에 있는 단어장 ${n}개는 지워지지 않고 폴더 밖으로 나옵니다.` : ''}`, '폴더 지우기')) return false;
  store.deleteFolder(f.id);
  return true;
}
export function manageFolder(f) {
  const name = h('input', { type: 'text', value: f.name, maxlength: '60', required: true });
  const close = () => dialog.close();
  const dialog = h('dialog', { class: 'dialog', onclose: () => dialog.remove() },
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        close();
        const next = name.value.trim();
        if (next && next !== f.name) { store.updateFolder(f.id, { name: next }); refresh(); }
      },
    },
    h('label', { class: 'field' }, h('span', null, '폴더 이름'), name),
    h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: close }, '닫기'), h('button', { class: 'btn primary' }, '저장'))),
    h('div', { class: 'menu' }, h('button', { type: 'button', onclick: async () => { close(); if (await removeFolder(f)) refresh(); } }, '폴더 지우기')));
  document.body.append(dialog);
  dialog.showModal();
}

export function manageDeck(d) {
  const name = h('input', { type: 'text', value: d.name, maxlength: '60', required: true });
  const folder = folderPicker(store.folderOf(d));
  const close = () => dialog.close();
  const then = (fn) => async () => { close(); await fn(); };
  const dialog = h('dialog', { class: 'dialog', onclose: () => dialog.remove() },
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        close();
        const change = { name: name.value.trim() || d.name, folder: folder.value() };
        if (change.name !== d.name || change.folder !== store.folderOf(d)) store.updateDeck(d.id, change);
        refresh();
      },
    },
    h('label', { class: 'field' }, h('span', null, '단어장 이름'), name), folder.el,
    h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: close }, '닫기'), h('button', { class: 'btn primary' }, '저장'))),
    h('div', { class: 'menu' },
      h('button', { type: 'button', onclick: then(() => exportDeck(d)) }, '엑셀로 내보내기'),
      h('button', {
        type: 'button', onclick: then(async () => {
          if (!await ask('3단계 학습 진도를 처음으로 되돌릴까요? 북마크와 테스트 기록은 남습니다.', '진도 되돌리기')) return;
          store.resetStages(d.id, d.words.map((w) => w.id));
          refresh();
        }),
      }, '학습 진도 되돌리기'),
      h('button', {
        type: 'button', onclick: then(async () => {
          if (!await ask(`'${d.name}' 단어장을 삭제할까요? 연동된 다른 기기에서도 사라지고 되돌릴 수 없습니다.`, '삭제')) return;
          store.deleteDeck(d.id);
          toast('단어장을 삭제했어요.');
          location.hash === '#/' ? refresh() : go('/');
        }),
      }, '단어장 삭제')));
  document.body.append(dialog);
  dialog.showModal();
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
