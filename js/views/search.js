// 단어 찾기. 모든 단어장에서 단어, 뜻, 유의어·반의어로 찾는다.
import { h, icon, go, refresh, soundButton } from '../ui.js';
import * as store from '../store.js';
import { briefMeaning, findWords } from '../word.js';
import { goal } from '../scope.js';

const MOST = 60;

function openSearch() {
  const open = ({ d, w }) => {
    dialog.close();
    goal.word = w.id;
    const path = `/d/${d.id}`;
    location.hash.slice(1) === path ? refresh() : go(path);
  };
  const list = h('ul', { class: 'found' });
  const note = h('p', { class: 'hint', role: 'status' });
  /** 찾은 부분을 파랗게 */
  const lit = (text, q) => { const i = q ? text.toLowerCase().indexOf(q) : -1; return i < 0 ? text : [text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)]; };
  let hits = [];
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    hits = findWords(store.decks(), q);
    note.textContent = !q ? '영어, 우리말 뜻, 유의어로 찾을 수 있어요.' : !hits.length ? '찾는 단어가 없어요.' : hits.length > MOST ? `${hits.length}개 중 ${MOST}개만 보여요. 더 적어 보세요.` : '';
    list.replaceChildren(...hits.slice(0, MOST).map((x) => h('li', null,
      h('button', { type: 'button', onclick: () => open(x) },
        h('b', null, lit(x.w.word, q)), h('span', null, lit(briefMeaning(x.w), q), x.related && h('i', null, ' = ', lit(x.related, q))), h('small', null, x.d.name)),
      soundButton(x.w.word, x.w.senses[0]?.pos))));
  };
  const input = h('input', { type: 'text', 'aria-label': '단어 찾기', placeholder: '단어나 뜻 찾기', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', oninput: draw });
  const step = (by) => {
    const all = [...list.querySelectorAll('li > button:first-child')];
    const to = all.indexOf(document.activeElement) + by;
    (to < 0 ? input : all[Math.min(to, all.length - 1)])?.focus();
  };
  const dialog = h('dialog', {
    class: 'dialog find', 'aria-label': '단어 찾기', onclose: () => dialog.remove(), onclick: (e) => { if (e.target === dialog) dialog.close(); },
    onkeydown: (e) => {
      if (e.isComposing || !/^Arrow(Down|Up)$/.test(e.key)) return;
      e.preventDefault();
      step(e.key === 'ArrowDown' ? 1 : -1);
    },
  },
  h('form', { onsubmit: (e) => { e.preventDefault(); if (hits[0]) open(hits[0]); } }, icon('search'), input, h('button', { class: 'text-btn', type: 'button', onclick: () => dialog.close() }, '닫기')),
  note, list);
  document.body.append(dialog);
  dialog.showModal();
  draw();
  input.focus();
}
/** 넓은 화면에서는 입력 칸처럼, 좁은 화면에서는 돋보기만 보인다. */
export const searchButton = () => h('button', { class: 'find-btn', type: 'button', 'aria-label': '단어 찾기', onclick: openSearch }, icon('search'), h('span', null, '단어나 뜻 찾기'), h('kbd', null, '/'));
// PC에서는 / 를 눌러 바로 찾는다.
addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || !document.querySelector('.find-btn')) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  e.preventDefault();
  openSearch();
});
