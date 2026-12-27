// 단어 하나를 고치거나 새로 쓴다. 뜻마다 유의어, 반의어, 예문을 한 카드에 묶어 고친다.
import { h, icon, topbar, go, ask, toast, refresh, segment, speak, POS_NAME } from '../ui.js';
import { rise } from '../motion.js';
import * as store from '../store.js';
import { emptyWord, parseSenses, parseRelated, relText, bySense } from '../word.js';
import { groupsOf, scopeOf, scopedWords, goal } from '../scope.js';
import { moveMarks } from '../marks.js';
import { missing } from './deck.js';

const label = (text, el, cls = '') => h('label', { class: `field ${cls}` }, h('span', null, text), el);
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const GROWS = CSS.supports('field-sizing', 'content');
/** 쓴 만큼 늘어나는 글 칸. onenter가 있으면 엔터로 줄을 바꾸지 않고 그 일을 한다. */
function area(value, props, onenter) {
  const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  const el = h('textarea', {
    class: 'grow', rows: '1', ...props, oninput: GROWS ? null : fit,
    onkeydown: onenter && ((e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); onenter(); } }),
  }, value);
  if (!GROWS) requestAnimationFrame(fit);
  return el;
}
let carried = null;   // 단어를 이어서 더할 때는 방금 쓴 Day를 그대로 넣어 둔다

export function editView(id, wordId) {
  const d = store.deck(id);
  const isNew = wordId === 'new';
  const w = isNew ? { ...emptyWord(), group: carried ?? (d ? scopeOf(d) : '') } : d?.words.find((x) => x.id === wordId);
  carried = null;
  if (!d || d.isSet || !w) return missing();
  const back = goal.back || `/d/${id}`;
  const all = scopedWords(d);
  const following = !isNew && all[all.findIndex((x) => x.id === w.id) + 1];
  let dirty = false;
  let level = w.level;
  let boxes = [];

  /** 입력 칸에서 엔터를 친 것과 똑같이 맨 앞의 저장 단추를 누른다. */
  const enter = () => form.requestSubmit(form.querySelector('.s-act button:not([type="button"])'));

  // ── 뜻 카드 ──
  const list = h('div', { class: 'sense-boxes' });
  /** 뜻 하나를 고치는 칸들. loose는 어느 뜻의 것인지 정하지 않은 유의어·반의어·예문 */
  function senseBox(s, loose = false) {
    const no = h('b', { class: 'sense-no' });
    const pos = h('select', { 'aria-label': '품사' }, h('option', { value: '' }, '품사'), Object.entries(POS_NAME).map(([k, name]) => h('option', { value: k, selected: k === s.pos }, name)));
    const ko = area(s.ko || '', { placeholder: '뜻', 'aria-label': '뜻' }, enter);
    const drop = h('button', { type: 'button', class: 'icon-btn', 'aria-label': '이 뜻 지우기', title: '이 뜻 지우기', onclick: () => { boxes = boxes.filter((b) => b !== box); dirty = true; drawBoxes(); } }, icon('trash'));
    // 건드리지 않은 칸은 원래 것을 그대로 두어, 다시 읽다가 모양이 달라지는 일이 없게 한다.
    const related = (key) => {
      const before = relText(s[key]);
      const input = h('input', { type: 'text', value: before, autocapitalize: 'off', spellcheck: 'false', placeholder: key === 'syn' ? 'hire, employ' : 'fire (해고하다)' });
      return { input, read: () => (input.value.trim() === before ? { [key]: s[key] } : parseRelated(input.value, key)) };
    };
    const syn = related('syn');
    const ant = related('ant');
    let rows = [];
    const examples = h('div', { class: 'ex-rows' });
    const more = h('button', { type: 'button', class: 'text-btn', onclick: () => { addExample().focus(); dirty = true; } }, '예문 추가');
    function addExample(e = { en: '', ko: '', src: '' }) {
      const en = area(e.en, { placeholder: '영어 예문', 'aria-label': '영어 예문', autocapitalize: 'off' }, () => koBox.focus());
      const koBox = area(e.ko, { placeholder: '해석', 'aria-label': '예문 해석' }, enter);
      const row = { focus: () => en.focus(), read: () => ({ ...e, en: oneLine(en.value), ko: oneLine(koBox.value) }) };
      const el = h('div', { class: 'ex-row' }, en, koBox, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '이 예문 지우기', title: '이 예문 지우기', onclick: () => { rows = rows.filter((r) => r !== row); el.remove(); dirty = true; } }, icon('cross')));
      rows.push(row);
      examples.append(el);
      rise([el], { y: 10 });
      return en;
    }
    s.ex.forEach(addExample);
    const box = {
      loose, no, drop,
      focus: () => ko.focus(),
      /** 영어 없이 해석만 쓴 예문 */
      halfDone: () => rows.find((r) => { const e = r.read(); return e.ko && !e.en; }),
      el: h('section', { class: 'card sense-box' },
        loose ? h('h2', null, '어느 뜻인지 정하지 않은 것') : h('div', { class: 'sense-top' }, no, pos, ko, drop),
        h('div', { class: 'pair' }, label('유의어', syn.input), label('반의어', ant.input)),
        examples, more),
      read() {
        const a = syn.read(), b = ant.read();
        const text = oneLine(ko.value);
        // 'ⓥ 버리다'처럼 품사까지 붙여넣은 뜻은 품사를 떼어 낸다.
        const [one, ...rest] = text === s.ko ? [] : parseSenses(text);
        const split = one && !rest.length;
        return { pos: (split && one.pos) || pos.value, ko: split ? one.ko : text, syn: [...a.syn || [], ...b.syn || []], ant: [...a.ant || [], ...b.ant || []], ex: rows.map((r) => r.read()).filter((e) => e.en) };
      },
    };
    return box;
  }
  function drawBoxes() {
    const real = boxes.filter((b) => !b.loose);
    real.forEach((b, i) => { b.no.textContent = i + 1; b.no.hidden = b.drop.hidden = real.length < 2; });
    list.replaceChildren(...boxes.map((b) => b.el));
  }
  const blank = () => senseBox({ pos: boxes.findLast((b) => !b.loose)?.read().pos || '', syn: [], ant: [], ex: [] });
  const { senses, loose } = bySense(w);
  boxes = senses.map((s) => senseBox(s));
  if (!boxes.length) boxes.push(blank());
  if (loose.syn.length || loose.ant.length || loose.ex.length) boxes.push(senseBox(loose, true));
  drawBoxes();
  const addSense = h('button', { type: 'button', class: 'btn plain add', onclick: () => {
    const box = blank();
    boxes.splice(boxes.filter((b) => !b.loose).length, 0, box);
    drawBoxes();
    rise([box.el]);
    box.focus();
    dirty = true;
  } }, icon('plus'), '뜻 추가');

  // ── 단어와 나머지 ──
  const word = h('input', { type: 'text', class: 'big-word', value: w.word, placeholder: '단어', 'aria-label': '단어', maxlength: '120', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', oninput: () => warnTwin() });
  const twin = h('p', { class: 'hint', role: 'status' });
  const warnTwin = () => {
    const text = oneLine(word.value).toLowerCase();
    twin.textContent = text && store.deck(id)?.words.some((x) => x.id !== w.id && x.word.toLowerCase() === text) ? '이 단어장에 이미 있는 단어예요.' : '';
  };
  const group = h('input', { type: 'text', value: w.group, list: 'group-names', placeholder: 'Day 01', maxlength: '40' });
  const derived = area(w.derived, { placeholder: 'virtually 사실상, 거의' });
  const origin = area(w.origin, {});

  function collect() {
    const text = oneLine(word.value);
    if (!text) { toast('단어를 써 주세요.'); word.focus(); return null; }
    const out = { senses: [], syn: [], ant: [], ex: [] };
    for (const box of boxes) {
      const got = box.read();
      const half = box.halfDone();
      if (half) { toast('영어 예문을 써 주세요.'); half.focus(); return null; }
      const empty = !got.ko && !got.syn.length && !got.ant.length && !got.ex.length;
      if (empty && (box.loose || boxes.length > 1)) continue;
      if (!box.loose && !got.ko) { toast('뜻을 써 주세요.'); box.focus(); return null; }
      const n = box.loose ? 0 : out.senses.length + 1;
      if (n) out.senses.push({ n, pos: got.pos, ko: got.ko });
      for (const key of ['syn', 'ant', 'ex']) out[key].push(...got[key].map((x) => ({ ...x, n })));
    }
    if (!out.senses.length) { toast('뜻을 써 주세요.'); boxes[0].focus(); return null; }
    return { ...w, id: w.id || store.uid(), word: text, group: group.value.trim(), level, derived: derived.value.trim(), origin: origin.value.trim(), ...out };
  }
  /** @param then 저장한 다음 할 일. 'more' 하나 더 쓰기, 'next' 다음 단어 고치기, 없으면 단어장으로 */
  function save(then) {
    const next = collect();
    if (!next) return;
    const now = store.deck(id)?.words;    // 고치는 동안 다른 기기에서 바뀐 단어장을 덮지 않게 다시 읽는다
    if (!now) { toast('다른 기기에서 이 단어장이 삭제됐어요.'); go('/'); return; }
    store.updateDeck(id, { words: now.some((x) => x.id === next.id) ? now.map((x) => (x.id === next.id ? next : x)) : [...now, next] });
    const { marks } = w.id ? store.wordProgress(id, w.id) : {};
    if (marks?.length) store.setMarks(id, { [w.id]: moveMarks(marks, w, next) });
    if (then) toast(`'${next.word}' 단어를 저장했어요.`);
    if (then === 'more') { carried = next.group; refresh(); return; }
    if (then === 'next') { go(`/d/${id}/edit/${following.id}`); return; }
    goal.word = next.id;
    go(back);
  }
  function remove() {
    const undo = store.removeWords(id, new Set([w.id]));
    toast(`'${w.word}' 단어를 지웠어요.`, () => { undo(); refresh(); });
    go(back);
  }

  const bar = topbar(isNew ? '단어 추가' : '단어 고치기', back,
    !isNew && h('button', { type: 'button', class: 'icon-btn', 'aria-label': '단어 지우기', title: '단어 지우기', onclick: remove }, icon('trash')));
  bar.querySelector('a').addEventListener('click', async (e) => {
    if (!dirty) return;
    e.preventDefault();
    if (await ask('고친 내용을 저장하지 않고 나갈까요?', '나가기')) go(back);
  });
  // 엔터는 맨 앞의 저장 단추를 누른 것과 같다. 새 단어는 이어서 쓰기 쉽게 '하나 더'가 앞에 온다.
  const form = h('form', { class: 'editor', autocomplete: 'off', oninput: () => { dirty = true; }, onsubmit: (e) => { e.preventDefault(); save(e.submitter?.value); } }, bar,
    h('main', { class: 'page edit' },
      h('div', { class: 'edit-main' },
        h('section', { class: 'card word-box' }, word, h('button', { type: 'button', class: 'icon-btn sound', 'aria-label': '발음 듣기', onclick: () => word.value.trim() && speak(word.value, boxes[0].read().pos) }, icon('sound')), twin),
        list, addSense),
      h('aside', { class: 'card edit-side' },
        label('Day·단원', group), h('datalist', { id: 'group-names' }, groupsOf(d).map((g) => h('option', { value: g }))),
        h('div', { class: 'field' }, h('span', null, '중요도'), segment('중요도', level, [[0, '없음'], [1, '★'], [2, '★★'], [3, '★★★']], (v) => { level = v; dirty = true; })),
        label('파생어·참고어', derived), label('어원', origin))),
    h('div', { class: 's-act' }, isNew
      ? [h('button', { class: 'btn', value: 'more' }, '저장하고 하나 더', h('kbd', null, 'Enter')), h('button', { class: 'btn primary' }, '저장')]
      : [following && h('button', { type: 'button', class: 'btn', onclick: () => save('next') }, '저장하고 다음 단어'), h('button', { class: 'btn primary' }, '저장', h('kbd', null, 'Enter'))]));
  if (isNew) setTimeout(() => word.focus({ preventScroll: true }));
  return form;
}
