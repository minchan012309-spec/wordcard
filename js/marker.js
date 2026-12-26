// 글자를 선택하면 뜨는 칠하기 도구. 화면의 [data-w] 단어 안 [data-f] 칸에서만 동작한다.
import { h } from './ui.js';
import { STYLES, fieldsOf, applyMark } from './marks.js';
import * as store from './store.js';

let current = null;   // { root, deckId, done }
let targets = [];
let hiding = 0;

const pick = (style) => {
  const { deckId, done } = current;
  const changed = {};
  for (const t of targets) {
    const w = store.deck(deckId)?.words.find((x) => x.id === t.id);
    const text = w && fieldsOf(w)[t.f];
    // 화면이 그려진 뒤 다른 기기에서 고친 단어는 건너뛴다.
    if (!text || text !== t.text) continue;
    changed[t.id] = applyMark(changed[t.id] || store.wordProgress(deckId, t.id).marks || [], t.f, text, t.start, t.end, style);
  }
  getSelection().removeAllRanges();
  hide();
  if (Object.keys(changed).length) { store.setMarks(deckId, changed); done(Object.keys(changed)); }
};

const bar = h('div', { class: 'marker', role: 'toolbar', 'aria-label': '칠하기', hidden: true, onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault() },
  STYLES.map(([c, label]) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: () => pick(c) }, h('span', { class: `m-${c}`, 'aria-hidden': 'true' }, '가'))),
  h('button', { type: 'button', class: 'erase', onclick: () => pick(null) }, '지우기'));
document.body.append(bar);

const hide = () => { bar.hidden = true; targets = []; };

/** 선택한 범위에 걸친 칸마다 몇 번째 글자부터 몇 번째까지인지 구한다. */
function selected(root) {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return [];
  const range = sel.getRangeAt(0);
  return [...root.querySelectorAll('[data-f]')].filter((el) => range.intersectsNode(el)).map((el) => {
    const offset = (node, at, fallback) => {
      if (!el.contains(node)) return fallback;
      const r = document.createRange();
      r.setStart(el, 0);
      r.setEnd(node, at);
      return r.toString().length;
    };
    const part = el.textContent;
    let start = offset(range.startContainer, range.startOffset, 0);
    let end = offset(range.endContainer, range.endOffset, part.length);
    while (start < end && /\s/.test(part[start])) start++;
    while (end > start && /\s/.test(part[end - 1])) end--;
    // 한 칸을 여러 줄로 나눠 그렸으면 data-text가 칸 전체 글자, data-at이 이 조각의 시작 위치다.
    const at = Number(el.dataset.at || 0);
    return { id: el.closest('[data-w]').dataset.w, f: el.dataset.f, text: el.dataset.text ?? part, start: start + at, end: end + at };
  }).filter((t) => t.start < t.end);
}

function update() {
  if (!current?.root.isConnected) { current = null; hide(); return; }
  const now = selected(current.root);
  clearTimeout(hiding);
  // 휴대전화에서는 도구를 누르는 순간 선택이 먼저 풀리기도 해서 조금 늦게 숨긴다.
  if (!now.length) { hiding = setTimeout(hide, 250); return; }
  targets = now;
  bar.hidden = false;
  place();
}

function place() {
  if (bar.hidden) return;
  const sel = getSelection();
  if (!sel.rangeCount) return;
  const box = sel.getRangeAt(0).getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: height } = bar;
  const left = Math.max(8, Math.min(box.left + box.width / 2 - w / 2, innerWidth - w - 8));
  const above = box.top - height - 10;
  bar.style.setProperty('--x', `${left}px`);
  bar.style.setProperty('--y', `${above > 64 ? above : Math.min(box.bottom + 10, innerHeight - height - 8)}px`);
}

document.addEventListener('selectionchange', () => { if (current) update(); });
addEventListener('scroll', place, { passive: true, capture: true });

/** root 안의 단어를 칠할 수 있게 한다. 칠한 뒤 바뀐 단어의 id로 done을 부른다. */
export function enableMarks(root, deckId, done) { current = { root, deckId, done }; }
