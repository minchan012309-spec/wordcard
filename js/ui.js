// 화면을 만드는 데 쓰는 작은 도구들. 글자는 모두 textContent로 넣어 HTML로 해석되지 않는다.
import { headwordPattern } from './importer.js';
import { bySense, relText, POS_LABEL } from './word.js';
import { play, pop, thumb } from './motion.js';
import { goodVoices, pickVoice } from './voice.js';
import * as ai from './ai-voice.js';
import { wake, canMix, mixWithMusic } from './audio.js';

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
  plus: 'M12 5v14M5 12h14',
  edit: 'M5 19l1-4L16 5l3 3L9 18z',
  folder: 'M3.500 7a1.500 1.500 0 011.500-1.500h4l2 2.500h8A1.500 1.500 0 0120.500 9.500V17a1.500 1.500 0 01-1.500 1.500H5A1.500 1.500 0 013.500 17z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  cross: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  down: 'M6 9.500l6 6 6-6',
  next: 'M9.500 6l6 6-6 6',
  list: 'M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01',
  grid: 'M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z',
  columns: 'M4 5h16v14H4zM9.500 5v14M14.800 5v14',
  deck: 'M7 4.500h9a2 2 0 012 2v11a2 2 0 01-2 2H7a1 1 0 01-1-1v-13a1 1 0 011-1zM9.500 4.500v15',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9.200a2.800 2.800 0 110 5.600 2.800 2.800 0 010-5.600z',
  eyeoff: 'M4 4l16 16M9.500 5.800A9 9 0 0112 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 01-2.700 3.400M6 7.700A16 16 0 002.500 12S6 18.500 12 18.500c1.500 0 2.800-.4 4-1',
  print: 'M7 9V4h10v5M7 17H4.500V9.500h15V17H17M7 14h10v6H7z',
  search: 'M11 4.500a6.500 6.500 0 110 13 6.500 6.500 0 010-13zM15.700 15.700L20 20',
  replay: 'M5 12a7 7 0 107-7c-2.400 0-4.300 1.100-5.600 2.700M6 4v4h4',
  undo: 'M8.500 6L4 10.500l4.500 4.500M4 10.500h9.800a5 5 0 010 10H10.500',
  loop: 'M17 3.500l3 3-3 3M4 11.500v-1a4 4 0 014-4h12M7 20.500l-3-3 3-3M20 12.500v1a4 4 0 01-4 4H4',
  shuffle: 'M4 7.500h3c4 0 6 9 10 9h3M4 16.500h3c1.600 0 2.800-1.400 3.900-3.100M13.400 10.200C14.500 8.700 15.600 7.500 17 7.500h3M17.500 5l2.500 2.500L17.500 10M17.500 14l2.500 2.500-2.500 2.500',
  play: 'M8 5.500l10.500 6.500L8 18.500z',
  pause: 'M8.500 6v12M15.500 6v12',
  trash: 'M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10 10.500v5.500M14 10.500v5.500',
  copy: 'M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4',
  move: 'M3.500 7A1.500 1.500 0 015 5.500h4l2 2.500h8a1.500 1.500 0 011.500 1.500V17a1.500 1.500 0 01-1.500 1.500H5A1.500 1.500 0 013.500 17zM9 13.300h6M12.700 10.800l2.500 2.500-2.500 2.500',
  save: 'M12 4v10.500M7.500 10.500L12 15l4.500-4.500M5 19.500h14',
  choose: 'M4 6.500l1.600 1.600L8.500 5M4 13.500l1.600 1.600L8.500 12M12 6.800h8M12 13.800h8M12 19.500h8M4.500 19.500H8',
  image: 'M4.500 5.500h15v13h-15zM4.500 15.500l4-4 3.500 3.500 2.500-2.500 5 5M15.300 9.200h.01',
  table: 'M4.500 5h15v14h-15zM4.500 10h15M10 10v9',
  sheet: 'M7 3.500h7l4 4v13H7zM14 3.500v4h4M10 12h5M10 15.500h5',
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

/** 누르면 그 자리에서 고칠 수 있는 제목. 엔터나 다른 곳을 누르면 저장, Esc는 취소. */
export function editableTitle(name, label, onsave) {
  const btn = h('button', { type: 'button', class: 'title-btn', 'aria-label': `${label} 고치기: ${name}`, onclick: edit }, h('span', null, name), icon('edit'));
  function edit() {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      const next = input.value.trim();
      if (ok && next && next !== name) { onsave(next); name = next; btn.firstChild.textContent = name; btn.setAttribute('aria-label', `${label} 고치기: ${name}`); }
      input.replaceWith(btn);
    };
    const input = h('input', {
      type: 'text', class: 'title-input', value: name, maxlength: '60', 'aria-label': label, onblur: () => finish(true),
      onkeydown: (e) => {
        if (e.isComposing) return;   // 한글 입력을 마치는 엔터는 저장으로 보지 않는다
        if (e.key === 'Enter') { e.preventDefault(); finish(true); btn.focus(); }
        if (e.key === 'Escape') { finish(false); btn.focus(); }
      },
    });
    btn.replaceWith(input);
    input.focus();
    input.select();
  }
  return btn;
}

// 상단 바 오른쪽 끝에 늘 있는 버튼. 앱을 켤 때 계정 버튼을 넣는다.
let corner = () => null;
export const setCorner = (make) => { corner = make; };

export function topbar(title, back, ...actions) {
  return h('header', { class: 'topbar' },
    back != null && h('a', { class: 'icon-btn', href: `#${back}`, 'aria-label': '뒤로' }, icon('back')),
    h('h1', null, title),
    h('div', { class: 'topbar-actions' }, actions, corner()));
}

let toastTimer;
let closeHere = null;   // 이 화면에서만 쓸 수 있는 알림을 닫는다
/** 화면 아래에 떠 있는 단추가 있으면 알림이 그 위에 뜨게 한다. moved는 다른 화면으로 옮겨 왔는지 */
export function placeToast(moved) {
  if (moved) { closeHere?.(); closeHere = null; }
  const bar = [...document.querySelectorAll('#app .s-act, .pick-bar')].map((el) => el.getBoundingClientRect()).find((r) => r.height && r.bottom > innerHeight - 60);
  document.getElementById('toast').style.setProperty('--lift', `${bar ? Math.round(innerHeight - bar.top) : 0}px`);
}
/** 아래에서 잠깐 올라오는 알림. undo를 주면 '되돌리기' 단추가 붙고 조금 더 오래 떠 있다. here면 화면을 옮길 때 닫힌다. */
export function toast(message, undo, here = false) {
  const el = document.getElementById('toast');
  const hide = () => el.classList.remove('show');
  closeHere = here ? hide : null;
  el.replaceChildren(h('span', null, message), undo ? h('button', { type: 'button', onclick: () => { hide(); undo(); } }, '되돌리기') : '');
  placeToast();
  el.classList.add('show');
  play(el, [{ opacity: 0, transform: 'translate(-50%, 28px) scale(.94)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { ms: 460 });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, undo ? 7000 : 3200);
}

/** 확인창. 고르면 true, 닫으면 false. */
export function ask(message, okLabel) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog', onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'ok'); } },
      h('p', null, message),
      h('form', { method: 'dialog', class: 'row end' },
        h('button', { class: 'btn plain', value: '' }, '취소'),
        h('button', { class: 'btn primary', value: 'ok' }, okLabel)));
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const canSpeak = 'speechSynthesis' in window;
if (canSpeak) speechSynthesis.getVoices();   // 목록은 조금 늦게 준비되므로 미리 불러 둔다
/** 노래를 들으면서 쓰는 중인지. 기기의 기본 목소리는 노래를 멈추게 해서, 이때는 AI 목소리로만 읽는다. */
const overMusic = () => canMix && prefs.music && ai.ready(ai.VOICES[0][0]);
/** AI로 읽을 목소리. 기기에 읽어 주는 기능이 없으면(안드로이드 앱 안의 브라우저 등) 고르지 않아도 AI로 읽는다. */
const aiVoice = () => ((canSpeak && !overMusic()) || ai.isAi(prefs.voice) ? prefs.voice : ai.VOICES[0][0]);
const useAi = () => ai.ready(aiVoice());
let told = false;   // 노래 위에서 읽지 못하는 단어가 있다고 알렸는지
/** 소리 내어 읽는다. pos(품사)는 AI 목소리가 record 같은 단어를 바르게 읽는 데 쓴다. must는 노래가 멈추더라도 꼭 들려야 하는지 */
export async function speak(text, pos, must = false) {
  if (!useAi()) { basicSpeak(text); return; }
  if (canSpeak) speechSynthesis.cancel();
  try { await ai.say(text, pos, aiVoice()); } catch (err) {
    if (err.message !== 'not in the pack') console.warn('AI voice', err);
    if (!overMusic() || must) { basicSpeak(text); return; }
    if (!told) toast(ai.usable() ? '이 단어는 읽지 못했어요.' : '노래를 끊지 않고 이 단어를 읽으려면 설정에서 AI 목소리를 모두 받아 주세요.');
    told = true;
  }
}
/** 곧 들을 단어를 미리 만들어 둔다. AI 목소리를 켰을 때만 */
let upcoming = [];
export function prepareSpeech(words = upcoming) {
  upcoming = words;
  if (useAi()) ai.prepare(words.map((w) => ({ text: w.word, pos: w.senses[0]?.pos })), aiVoice());
}
/** 마우스를 올린 단어의 소리를 먼저 만든다. */
export const speakSoon = (w) => { if (useAi()) ai.soon(w.word, w.senses[0]?.pos, aiVoice()); };
setTimeout(() => { if (useAi()) ai.warm(); }, 600);
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { if (useAi()) wake(); }, { capture: true, passive: true });

function basicSpeak(text) {
  if (!canSpeak) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\([^)]*\)|[~…]/g, ' '));
  u.lang = 'en-US';
  u.rate = 0.95;
  const voice = pickVoice(speechSynthesis.getVoices(), prefs.voice);
  if (voice) { u.voice = voice; u.lang = voice.lang; }
  speechSynthesis.speak(u);
}

export function soundButton(text, pos) {
  if (!canSpeak && !ai.supported) return null;
  const btn = h('button', {
    class: 'icon-btn sound', type: 'button', 'aria-label': `${text} 발음 듣기`,
    onclick: async (e) => {
      e.stopPropagation();
      btn.setAttribute('aria-busy', 'true');   // 소리를 만드는 동안 깜박인다
      await speak(text, pos);
      btn.removeAttribute('aria-busy');
    },
  }, icon('sound'));
  return btn;
}

export function starButton(on, toggle) {
  const btn = h('button', {
    class: 'icon-btn star', type: 'button', 'aria-label': '북마크', 'aria-pressed': String(on),
    onclick: (e) => {
      e.stopPropagation();
      on = !on;
      btn.setAttribute('aria-pressed', String(on));
      if (on) pop(btn.firstChild);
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

/** '약속[계약]하다'가 대괄호에서 줄이 바뀌지 않게 붙인다. */
export const unbroken = (ko) => ko.replace(/(?<=[가-힣])\[/g, '\u2060[').replace(/\](?=[가-힣])/g, ']\u2060');
export const POS_NAME = { 명: '명사', 동: '동사', 형: '형용사', 부: '부사', 전: '전치사', 접: '접속사', 대: '대명사', 감: '감탄사', 숙: '숙어' };
export const posMark = (pos) => pos && h('span', { class: 'pos', 'aria-label': POS_NAME[pos], role: 'img' }, POS_LABEL[pos]);
/** 유의어는 '=', 반의어는 '↔'로 구분한다. */
const relatedLine = (g) => (g.syn.length || g.ant.length) ? h('p', { class: 'related' },
  [['syn', '유의어', '='], ['ant', '반의어', '↔']].map(([key, name, sign]) => g[key].length > 0 && h('span', { class: key },
    h('i', { title: name, role: 'img', 'aria-label': name }, sign), relText(g[key])))) : null;

/**
 * 뜻마다 유의어·반의어·예문을 묶어 보여준다. 리스트와 카드가 함께 쓴다.
 * @param cover (종류, 내용) => 가릴 때 감싸는 함수. 종류는 'word' 또는 'meaning'
 */
export function senseList(w, { cover = (_, c) => c } = {}) {
  const { senses, loose } = bySense(w);
  const example = (e) => h('p', { class: 'example' },
    h('span', { class: 'en' }, markHeadword(e.en, w.word, (t) => h('b', null, cover('word', t)))),
    e.ko && h('small', { class: 'ex-ko' }, h('span', null, cover('meaning', e.ko))));
  const group = (g, head) => h('div', { class: 'sense' },
    h('div', { class: 's-def' }, head, relatedLine(g)),
    g.ex.length > 0 && h('div', { class: 's-ex', 'data-no': senses.length > 1 && g.n ? g.n : null }, g.ex.map(example)));
  const extra = loose.syn.length || loose.ant.length || loose.ex.length;
  return h('div', { class: 'senses', 'data-n': (senses.length || 1) + (extra > 0) },
    senses.length ? senses.map((s) => group(s, h('p', { class: 'meaning' },
      senses.length > 1 && h('i', { class: 'sense-no' }, s.n),
      posMark(s.pos),
      h('span', { class: 'ko' }, cover('meaning', unbroken(s.ko)))))) : h('p', { class: 'meaning no-mean' }, '뜻 없음'),
    extra > 0 && group(loose));
}

// ── 보기 설정 ── 기기마다 기억한다.
const PREFS = 'wordcard:view';
/**
 * ex 예문, ko 예문 해석(학습), exKo 예문 학습의 해석, listKo/listEx/listRel 단어장 목록의 해석, 예문, 유의어·반의어, write 스펠에서 쓸 것
 * music 노래를 들으면서 쓸지
 * know 뜻이 여러 개면 어디까지 알아야 맞는지('all' 모두, 'each' 번호마다, 'one' 하나만), what 마지막으로 공부한 것(단어 s, 유반의어 r, 예문 e), loop 계속 반복
 */
export const prefs = { ex: true, ko: false, exKo: true, listKo: true, listEx: true, listRel: true, write: 'en', deck: 'list', cardKo: false, auto: true, speed: 'normal', sound: true, fx: true, music: false, voice: '', know: 'all', what: 's', loop: false, loopBy: 'one', home: 'grid', sort: 'new', theme: '', front: 'word', pace: 'normal', zWord: 1, zMean: 1, zEx: 1 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS))); } catch { /* 처음이면 기본값 */ }
prefs.voice = ai.RENAMED[prefs.voice] || prefs.voice;
if (prefs.music) mixWithMusic(true);
export const setPref = (key, value) => { prefs[key] = value; localStorage.setItem(PREFS, JSON.stringify(prefs)); };

// 글자 크기는 화면 전체에 배율로 건다. 인쇄물은 인쇄 화면의 글자 크기를 따로 쓴다.
const SIZES = [['zWord', '--z-word', '단어'], ['zMean', '--z-mean', '뜻'], ['zEx', '--z-ex', '예문, 유의어']];
const applySizes = () => SIZES.forEach(([key, name]) => document.documentElement.style.setProperty(name, prefs[key]));
applySizes();
/** 단추로 한 칸씩 줄이고 늘리는 줄 */
export function stepRow(label, value, { min, max, by, show }, set) {
  const out = h('output');
  const draw = () => { out.textContent = show(value); less.disabled = value <= min; more.disabled = value >= max; };
  const step = (d) => { value = Math.round(Math.min(max, Math.max(min, value + d)) * 10) / 10; set(value); draw(); };
  const less = h('button', { type: 'button', 'aria-label': `${label} 작게`, onclick: () => step(-by) }, '−');
  const more = h('button', { type: 'button', 'aria-label': `${label} 크게`, onclick: () => step(by) }, '+');
  draw();
  return h('div', { class: 'size-row' }, h('span', null, label), less, out, more);
}
/** 단어, 뜻, 예문의 글자 크기를 10%씩 바꾸는 줄들 */
export const sizeRows = () => h('div', { class: 'sizes' }, h('h3', null, '글자 크기'), SIZES.map(([key, , label]) =>
  stepRow(label, prefs[key], { min: 0.6, max: 1.8, by: 0.1, show: (v) => `${Math.round(v * 100)}%` }, (v) => { setPref(key, v); applySizes(); })));

/** 눈 모양 단추. 켜면 보이고 끄면 숨긴다. */
export function eyeToggle(key, label, apply) {
  const btn = h('button', { type: 'button', class: 'eye', onclick: () => { setPref(key, !prefs[key]); draw(); pop(btn.firstChild); apply(); } });
  const draw = () => { btn.replaceChildren(icon(prefs[key] ? 'eye' : 'eyeoff'), label, h('span', null, prefs[key] ? '보임' : '숨김')); btn.setAttribute('aria-pressed', String(prefs[key])); };
  draw();
  btn.sync = draw;
  return btn;
}
/** 켜고 끄는 스위치 한 줄 */
export const toggleRow = (label, key, apply) => h('label', { class: 'switch' }, h('span', null, label),
  h('input', { type: 'checkbox', role: 'switch', checked: prefs[key], onchange: (e) => { setPref(key, e.target.checked); apply(); } }));
/** 발음 목소리 고르기. 고르면 바로 들려준다. AI 목소리는 받은 기기에서만 고를 수 있다. */
export function voiceSelect() {
  const top = h('div', { class: 'voice-top' });
  const note = h('p', { class: 'hint' }, '무음 모드에서는 발음이 들리지 않아요.');
  const mix = canMix && toggleRow('노래 들으면서 쓰기', 'music', () => { mixWithMusic(prefs.music); told = false; draw(); prepareSpeech(); });
  const el = h('div', { class: 'field voice' }, top, mix, mix && note);
  const listen = h('button', { class: 'btn small sound', type: 'button', onclick: () => sample() }, icon('sound'), '들어보기');
  const sample = async () => {
    listen.setAttribute('aria-busy', 'true');
    await speak('This is how I sound.');
    listen.removeAttribute('aria-busy');
  };
  const draw = () => {
    const all = canSpeak ? speechSynthesis.getVoices() : [];
    const now = useAi() ? aiVoice() : pickVoice(all, prefs.voice)?.voiceURI;
    const list = [...(now ? [] : [['', '기기 기본 목소리']]), ...ai.VOICES.filter(([v]) => ai.ready(v)), ...(overMusic() ? [] : goodVoices(all)).map((v) => [v.voiceURI, `${v.name.replace(/\s*\(?English.*$/i, '') || v.name}${/GB/.test(v.lang) ? ' (영국)' : ''}`])];
    note.hidden = !prefs.music;
    top.replaceChildren(h('span', null, '발음 목소리'),
      list.length > 0 && h('div', { class: 'voice-pick' }, h('select', { 'aria-label': '발음 목소리', onchange: (e) => { setPref('voice', e.target.value); sample(); prepareSpeech(); } }, list.map(([v, name]) => h('option', { value: v, selected: v === now }, name))), listen) || '',
      ai.supported && aiRow() || '');
  };
  function aiRow() {
    if (ai.isInstalling()) {
      const bar = h('b');
      const num = h('em');
      const show = (v) => { if (!el.isConnected && v) { ai.progress.listeners.delete(show); return; } bar.style.width = `${v * 100}%`; num.textContent = `${Math.floor(v * 100)}%`; };
      ai.progress.listeners.add(show);
      show(ai.progress.value);
      return h('div', { class: 'ai-voice' }, h('p', null, 'AI 목소리를 받고 있어요. 창을 닫아도 계속 받아요.'), h('span', { class: 'done-bar' }, h('i', null, bar), num));
    }
    if (ai.usable()) return h('button', { type: 'button', class: 'text-btn', onclick: async () => { await ai.remove(); if (ai.isAi(prefs.voice) && !ai.ready(prefs.voice)) setPref('voice', ''); draw(); } }, 'AI 목소리 지우기');
    const get = async () => {
      const done = ai.install();
      draw();
      try {
        await done;
        if (!ai.isAi(prefs.voice)) setPref('voice', ai.VOICES[0][0]);
        toast('AI 목소리를 쓸 수 있어요.');
        if (el.isConnected) sample();
        prepareSpeech();
      } catch (err) {
        console.warn('AI voice install', err);
        toast('AI 목소리를 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      }
      draw();
    };
    return h('div', { class: 'ai-voice' },
      h('p', null, ai.gaveUp() ? '이 기기에서는 AI 목소리를 켜지 못했어요. 메모리가 모자랄 수 있어요.' : 'AI 목소리는 자주 쓰는 단어를 바로 읽어요. 숙어와 드문 단어까지 AI로 들으려면 이 기기에 한 번 받아 두세요.'),
      h('button', { type: 'button', class: 'btn small', onclick: get }, ai.gaveUp() ? '다시 받기' : '모두 받기', h('small', null, '약 70MB')));
  }
  draw();
  return el;
}
/** 작은 창. 바깥을 누르면 닫힌다. 넓은 화면에서는 누른 단추(at) 옆에, 폰에서는 아래에서 올라온다. */
export function popover(label, content, onclose, at) {
  const dialog = h('dialog', { class: `dialog pop ${at ? 'narrow' : ''}`, 'aria-label': label, onclose: () => { onclose?.(); dialog.remove(); }, onclick: (e) => { if (e.target === dialog) dialog.close(); } },
    h('div', { class: 'pop-body', tabindex: '-1', autofocus: true }, content));   // 첫 단추에 초점 테두리가 생기지 않게 창 자체에 초점을 둔다
  document.body.append(dialog);
  const spot = at?.getBoundingClientRect();
  dialog.showModal();
  dialog.scrollTop = 0;
  if (spot && innerWidth >= 700) {
    const { offsetWidth: wide, offsetHeight: tall } = dialog;
    const below = spot.bottom + 6 + tall <= innerHeight - 12;
    dialog.style.margin = `${Math.max(12, below ? spot.bottom + 6 : spot.top - tall - 6)}px auto auto ${Math.max(12, Math.min(spot.right - wide, innerWidth - wide - 12))}px`;
    dialog.style.transformOrigin = `100% ${below ? 0 : 100}%`;
  }
  return dialog;
}
/** 할 일을 고르는 메뉴. items는 [그림, 이름, 할 일, 위험한지] */
export function menu(label, items, at) {
  const dialog = popover(label, [h('h2', null, label), h('div', { class: 'menu' }, items.filter(Boolean).map(([sign, text, run, danger]) =>
    h('button', { type: 'button', class: danger ? 'danger' : '', onclick: () => { dialog.close(); run(); } }, icon(sign), text)))], null, at);
}
export const menuButton = (label, items) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${label} 메뉴`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); menu(label, items(), e.currentTarget); } }, icon('more'));
// 해석을 숨겼을 때는 가려진 해석을 눌러 그 문장만 볼 수 있다.
document.addEventListener('click', (e) => { e.target.closest?.('.no-ko .ex-ko, .no-gko .gap-ko')?.classList.toggle('peek'); });

/** 끝낸 만큼 도는 원그래프. 다 끝냈으면 파란 동그라미에 체크를 그린다. */
export function ring(p, label = p === 100 ? icon('check') : h('em', null, p, h('small', null, '%'))) {
  const el = h('span', { class: `ring ${p === 100 ? 'full' : ''}`, role: 'img', 'aria-label': `학습 ${p}%` });
  el.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26.5"/>${p ? `<circle class="on" cx="30" cy="30" r="26.5" pathLength="100" stroke-dasharray="${p} 100"/>` : ''}</svg>`;
  el.append(label);
  return el;
}
/** 폴더 그림. 로고처럼 주머니에 카드가 꽂혀 있다. 비어 있으면 주머니만 그린다. */
export function pocket(n) {
  const el = h('span', { class: 'pocket', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 88 90">${n > 1 ? '<rect class="back" x="21" y="9" width="48" height="64" rx="11"/>' : ''}${n ? '<rect class="front" x="19" y="9" width="48" height="64" rx="11"/>' : ''}<path d="M4 45.500c0-4.300 4.100-7.200 8.200-5.900C22.500 42.900 32.700 44.500 44 44.500s21.500-1.600 31.800-4.900c4.100-1.300 8.200 1.600 8.200 5.900V64c0 14-9.700 23.500-23.700 23.500H27.700C13.700 87.500 4 78 4 64z"/></svg>`;
  return el;
}

/** 이름 하나를 묻는 창. 취소하면 null. */
export function askName(label, value, okLabel) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'text', value, maxlength: '60', required: true });
    const dialog = h('dialog', { class: 'dialog', onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'ok' ? input.value.trim() || null : null); } },
      h('form', { method: 'dialog' },
        h('label', { class: 'field' }, h('span', null, label), input),
        h('div', { class: 'row end' },
          h('button', { class: 'btn plain', type: 'button', onclick: () => dialog.close('') }, '취소'),
          h('button', { class: 'btn primary', value: 'ok' }, okLabel))));
    document.body.append(dialog);
    dialog.showModal();
    input.select();
  });
}

/** 글자마다 글자 크기의 몇 배쯤 되는지. 여기 없는 글자는 .7로 본다. */
const EM = [[/[ijl']/, .3], [/[frt-]/, .43], [/[csvxyz]/, .59], [/[mwMW]/, 1.08], [/[A-Z]/, .8]];
/** 가장 긴 조각의 너비가 글자 크기의 몇 배인지 어림한다. 좁은 칸에서 긴 단어를 줄일 때 쓴다. */
const wordStyle = (word) => ({
  class: /\s/.test(word) && word.length > 12 ? 'phrase' : '',
  style: `--em:${Math.max(1, ...word.split(/\s+/).map((part) => [...part].reduce((sum, c) => sum + (EM.find(([re]) => re.test(c))?.[1] ?? .7), 0))).toFixed(2)}`,
});
/** 목록의 표제어와 카드의 단어. 칸보다 긴 단어는 들어갈 만큼만 작아진다. */
export const headword = (word, content = word) => { const { class: cls, style } = wordStyle(word); return h('p', { class: `headword ${cls}`, style }, content); };
export const cardWord = (word) => h('b', wordStyle(word), word);

/** 인쇄에서 긴 단어가 중간에 잘리지 않게 글자 크기를 정하는 클래스 */
export function lengthClass(word) {
  const longest = Math.max(...word.split(/[\s-]+/).map((t) => t.length));
  return longest > 12 ? 'xlong' : longest > 9 ? 'long' : '';
}

/** 여러 개를 켜고 끄는 알약 단추 하나. toggle(켜졌는지)이 false를 돌려주면 바뀌지 않는다. */
export function chip(name, on, toggle) {
  const el = h('button', { type: 'button', class: 'chip', onclick: () => { if (toggle(!on) !== false) { on = !on; draw(); } } });
  const draw = () => { el.setAttribute('aria-pressed', String(on)); el.replaceChildren(on ? icon('check') : '', name); };
  draw();
  return el;
}

export function segment(label, value, options, onpick) {
  const buttons = options.map(([v, text, sign]) => h('button', {
    type: 'button', 'aria-pressed': String(v === value),
    onclick: (e) => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      place();
      onpick(v);
    },
  }, sign && icon(sign), text));
  const el = h('div', { class: 'segment', role: 'group', 'aria-label': label }, buttons);
  const place = thumb(el, label, '[aria-pressed="true"]');
  return el;
}

export const refresh = () => dispatchEvent(new Event('hashchange'));

/** 화면이 살아 있는 동안만 키보드 입력을 받는다. */
let keyHandler = null;
export const setKeys = (fn) => { keyHandler = fn; };
addEventListener('keydown', (e) => {
  if (!keyHandler || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  keyHandler(e);
});
