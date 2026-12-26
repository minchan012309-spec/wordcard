// 화면을 만드는 데 쓰는 작은 도구들. 글자는 모두 textContent로 넣어 HTML로 해석되지 않는다.
import { headwordPattern } from './importer.js';
import { bySense, POS_LABEL } from './word.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !k.startsWith('aria') && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  star: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.600 9.700l5.800-.8z',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  plus: 'M12 5v14M5 12h14',
  edit: 'M5 19l1-4L16 5l3 3L9 18z',
  folder: 'M3.500 7a1.500 1.500 0 011.500-1.500h4l2 2.500h8A1.500 1.500 0 0120.500 9.500V17a1.500 1.500 0 01-1.500 1.500H5A1.500 1.500 0 013.500 17z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  print: 'M7 9V4h10v5M7 17H4.500V9.500h15V17H17M7 14h10v6H7z',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  svg.append(p);
  return svg;
}

export const go = (path) => { location.hash = path; };

export function topbar(title, back, ...actions) {
  return h('header', { class: 'topbar' },
    back != null && h('a', { class: 'icon-btn', href: `#${back}`, 'aria-label': '뒤로' }, icon('back')),
    h('h1', null, title),
    h('div', { class: 'topbar-actions' }, actions));
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/** 확인창. 고르면 true, 닫으면 false. */
export function ask(message, okLabel, { danger = false } = {}) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog', onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'ok'); } },
      h('p', null, message),
      h('form', { method: 'dialog', class: 'row end' },
        h('button', { class: 'btn', value: '' }, '취소'),
        h('button', { class: danger ? 'btn danger' : 'btn primary', value: 'ok' }, okLabel)));
    document.body.append(dialog);
    dialog.showModal();
  });
}

let voice = null;
export const canSpeak = 'speechSynthesis' in window;
export function speak(text) {
  if (!canSpeak) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\([^)]*\)|[~…]/g, ' '));
  u.lang = 'en-US';
  u.rate = 0.9;
  voice ||= speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'en-US');
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

export const soundButton = (text) => canSpeak && h('button', {
  class: 'icon-btn', type: 'button', 'aria-label': `${text} 발음 듣기`,
  onclick: (e) => { e.stopPropagation(); speak(text); },
}, icon('sound'));

export function starButton(on, toggle) {
  const btn = h('button', {
    class: 'icon-btn star', type: 'button', 'aria-label': '북마크', 'aria-pressed': String(on),
    onclick: (e) => {
      e.stopPropagation();
      on = !on;
      btn.setAttribute('aria-pressed', String(on));
      toggle(on);
    },
  }, icon('star'));
  return btn;
}

/** 예문에서 표제어 부분만 make()로 감싼다. 못 찾으면 예문을 그대로 돌려준다. */
export function markHeadword(sentence, word, make) {
  const m = headwordPattern(word)?.exec(sentence);
  if (!m) return [sentence];
  return [sentence.slice(0, m.index), make(m[0]), sentence.slice(m.index + m[0].length)];
}

const POS_NAME = { 명: '명사', 동: '동사', 형: '형용사', 부: '부사', 전: '전치사', 접: '접속사', 대: '대명사', 감: '감탄사', 숙: '숙어' };
export const posMark = (pos) => pos && h('span', { class: 'pos', 'aria-label': POS_NAME[pos], role: 'img' }, POS_LABEL[pos]);
const relText = (list) => list.map((r) => (r.note ? `${r.w} (${r.note})` : r.w)).join(', ');
/** 유의어는 '=', 반의어는 '↔'로 구분한다. */
export const relatedLine = ({ syn, ant }) => (syn.length || ant.length) ? h('p', { class: 'related' },
  syn.length ? h('span', { class: 'syn' }, h('i', { title: '유의어', role: 'img', 'aria-label': '유의어' }, '='), relText(syn)) : null,
  ant.length ? h('span', { class: 'ant' }, h('i', { title: '반의어', role: 'img', 'aria-label': '반의어' }, '↔'), relText(ant)) : null) : null;

/**
 * 뜻마다 유의어·반의어·예문을 묶어 보여준다. 리스트와 카드가 함께 쓴다.
 * @param cover (종류, 내용) => 가릴 때 감싸는 함수. 종류는 'word' 또는 'meaning'
 */
export function senseList(w, { cover = (_, c) => c, examples = true } = {}) {
  const { senses, loose } = bySense(w);
  const example = (e) => h('p', { class: 'example' },
    h('span', { class: 'en' }, markHeadword(e.en, w.word, (t) => h('b', null, cover('word', t)))),
    e.ko && h('small', null, cover('meaning', e.ko)));
  const group = (g, head) => h('div', { class: 'sense' },
    h('div', { class: 's-def' }, head, relatedLine(g)),
    examples && g.ex.length > 0 && h('div', { class: 's-ex' }, g.ex.map(example)));
  const extra = loose.syn.length || loose.ant.length || loose.ex.length;
  return h('div', { class: 'senses' },
    senses.length ? senses.map((s) => group(s, h('p', { class: 'meaning' },
      senses.length > 1 && h('i', { class: 'sense-no' }, s.n),
      posMark(s.pos),
      cover('meaning', s.ko)))) : h('p', { class: 'meaning' }, '뜻 없음'),
    extra > 0 && group(loose));
}

/** 이름 하나를 묻는 창. 취소하면 null. */
export function askName(label, value, okLabel) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'text', value, maxlength: '60', required: true });
    const dialog = h('dialog', { class: 'dialog', onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'ok' ? input.value.trim() || null : null); } },
      h('form', { method: 'dialog' },
        h('label', { class: 'field' }, h('span', null, label), input),
        h('div', { class: 'row end' },
          h('button', { class: 'btn', type: 'button', onclick: () => dialog.close('') }, '취소'),
          h('button', { class: 'btn primary', value: 'ok' }, okLabel))));
    document.body.append(dialog);
    dialog.showModal();
    input.select();
  });
}

/** 긴 단어가 중간에 잘리지 않게 글자 크기를 정하는 클래스 */
export function lengthClass(word) {
  const longest = Math.max(...word.split(/[\s-]+/).map((t) => t.length));
  return longest > 12 ? 'xlong' : longest > 9 ? 'long' : '';
}

export const segment = (label, value, options, onpick) => h('div', { class: 'segment', role: 'group', 'aria-label': label },
  options.map(([v, text]) => h('button', {
    type: 'button', 'aria-pressed': String(v === value),
    onclick: (e) => {
      for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      onpick(v);
    },
  }, text)));

export const refresh = () => dispatchEvent(new Event('hashchange'));

/** 화면이 살아 있는 동안만 키보드 입력을 받는다. */
let keyHandler = null;
export const setKeys = (fn) => { keyHandler = fn; };
addEventListener('keydown', (e) => {
  if (!keyHandler || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  keyHandler(e);
});
