// 플래시카드, 3단계 반복 학습, 테스트
//
// 위에서부터 머리글, 구간, 진행 줄, 문제, 답, 화면 아래에 떠 있는 단추 순서다.
import { chime } from '../audio.js';
import { h, icon, posMark, unbroken, go, soundButton, starButton, speak, senseList, markHeadword, setKeys, refresh, segment, chip, prefs, setPref, eyeToggle, toggleRow, popover, voiceSelect, sizeRows, prepareSpeech, canSpeak } from '../ui.js';
import { rise, slide, shake, pop, sendAway, countUp, thumb, flip, play } from '../motion.js';
import * as store from '../store.js';
import { isWrong } from '../review.js';
import { shuffle, makeChoices, checkSpelling, gradeMeaning, meaningParts, makeParts, pickQuestions, dealTypes, LoopQueue } from '../quiz.js';
import { briefMeaning, bySense } from '../word.js';
import { headwordPattern } from '../importer.js';
import { scopedWords, scopeOf, sections, sectionName, sectionSize } from '../scope.js';
import { missing, sizeSelect } from './deck.js';

const STAGE_NAMES = ['암기', '리콜', '스펠'];
const button = (text, onclick, cls = '', key) => h('button', { type: 'button', class: `btn ${cls}`, onclick }, text, key && h('kbd', null, key));
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
const onButton = (e) => e.target.closest?.('button, a, summary');
/** 뜻을 편 다음: 스페이스는 몰라요, 엔터는 알아요. 누르고 있는 동안 여러 장이 넘어가지 않게 한 번만 받는다. */
function answerKey(e, no, yes) {
  const pick = { ' ': no, 1: no, Enter: yes, 2: yes }[e.key];
  if (!pick || e.repeat || onButton(e)) return;
  e.preventDefault();
  pick();
}
/** '다음'을 누르려는 순간에 화면이 저절로 넘어가면 새 문제가 눌린다. 막 넘어온 직후의 손가락은 받지 않는다. */
const settled = (fn) => { const born = performance.now(); return (e) => { if (!e.detail || performance.now() - born > 260) fn(); }; };

/**
 * 공부 화면의 틀.
 * @param head 맨 위, 뒤로 가기 옆에 놓을 것 (제목이나 단계 탭)
 * @param options 그 화면에만 있는 고르기 단추
 * @param settings 오른쪽 위 설정 단추를 누르면 나오는 줄들
 */
function board(id, head, options, settings) {
  const count = h('span', { class: 's-count', role: 'status' });
  const fill = h('i');
  const progress = h('div', { class: 's-progress' }, h('div', { class: 'track', 'aria-hidden': 'true' }, fill), count);
  const bar = h('div', { class: 's-bar' });
  const ask = h('div', { class: 's-q' });
  const star = h('span', { class: 's-star' });
  const main = h('div', { class: 's-main' });
  const act = h('div', { class: 's-act' });
  const eyes = [eyeToggle('ex', '예문', () => applyPrefs()), eyeToggle('ko', '예문 해석', () => applyPrefs())];
  // 마우스로 연 창을 닫으면 설정 단추에서 초점을 뺀다. 남아 있으면 스페이스를 누를 때 창이 또 열린다.
  const openSettings = (e) => popover('학습 설정', [h('h2', null, '학습 설정'),
    settings?.(), toggleRow('예문 보기', 'ex', sync), toggleRow('예문 해석 보기', 'ko', sync), sizeRows(), voiceSelect()], () => e.detail && document.activeElement?.closest('button')?.blur());
  const sync = () => { applyPrefs(); eyes.forEach((x) => x.sync()); };
  const opts = h('div', { class: 's-opts' }, options, h('div', { class: 'eyes pc-only' }, eyes));
  const tools = h('div', { class: 's-tools' }, star, h('button', { class: 'icon-btn', type: 'button', 'aria-label': '학습 설정', onclick: openSettings }, icon('gear')));
  const body = h('div', { class: 's-body' }, ask, main);
  const el = h('main', { class: 'study' },
    h('header', { class: 's-top' }, h('a', { class: 'icon-btn', href: `#/d/${id}`, 'aria-label': '뒤로' }, icon('back')), head),
    bar, opts, tools, progress, body, act);
  const applyPrefs = () => { el.classList.toggle('no-ex', !prefs.ex); el.classList.toggle('no-ko', !prefs.ko); };
  applyPrefs();
  // 마우스로 누른 버튼에 초점이 남아 있으면 스페이스와 엔터가 그 버튼을 또 누른다.
  el.addEventListener('click', (e) => { if (e.detail) document.activeElement?.closest('button')?.blur(); });
  return {
    el, bar, ask, main, act, applyPrefs,
    /**
     * 한 문제를 그린다. mode는 화면 종류를 나타내는 클래스, word는 북마크할 수 있는 지금 단어.
     * move: 1은 다음 문제, -1은 앞 문제로 넘기고, 0은 같은 문제에서 답만 펼친다. away는 앞 문제가 나가는 쪽
     */
    show({ mode, question, word, answer = [], actions = [], move = 1, away = move * -90 }) {
      if (move) { sendAway(body, away); scrollTo(0, 0); }   // 긴 문제를 내려 보던 중이면 새 문제는 맨 위부터
      el.className = `study ${mode}`;
      applyPrefs();
      opts.hidden = tools.hidden = mode === 'finish' || mode === 'setup';
      ask.replaceChildren(...[question].flat().filter(Boolean));
      star.replaceChildren(word ? starButton(store.wordProgress(id, word.id).star, (on) => store.setStar(id, word.id, on)) : '');
      main.replaceChildren(...[answer].flat().filter(Boolean));
      act.replaceChildren(...actions.filter(Boolean));
      if (move) {
        slide(ask, move * 90, { ms: 460, delay: 50 });
        const items = main.querySelectorAll('.choice, .sense, .result-list li, .set-row, #write');
        rise(items, { delay: 130, step: mode === 'finish' ? 26 : 45 });
      } else rise(main.querySelectorAll('.sense'), { y: 14, step: 60 });
    },
    actions(...list) { act.replaceChildren(...list); rise(list, { y: 10 }); },
    progress(done, total, text = `${done}/${total}`) {
      progress.hidden = !total;
      fill.style.width = `${total ? (done / total) * 100 : 0}%`;
      count.textContent = text;
    },
  };
}

/** 다 끝냈을 때 그려지는 체크 */
function doneMark() {
  const mark = icon('check');
  mark.firstChild.setAttribute('pathLength', '1');
  return h('div', { class: 'done-mark', 'aria-hidden': 'true' }, mark);
}
const pron = (w) => soundButton(w.word, w.senses[0]?.pos);
const longest = (list) => Math.max(...list.map((t) => t.length));
/** 긴 숙어를 most 글자가 넘지 않게 줄로 나눈다. 줄 수가 늘지 않는 데까지 폭을 좁혀 줄 길이를 비슷하게 맞춘다. */
function balance(word, most) {
  const [first, ...rest] = word.trim().split(/\s+/);
  const wrap = (width) => rest.reduce((lines, t) => {
    const joined = `${lines.at(-1)} ${t}`;
    return joined.length > width ? [...lines, t] : [...lines.slice(0, -1), joined];
  }, [first]);
  const least = longest([first, ...rest]);
  let width = Math.max(most, least);
  while (width > least && wrap(width - 1).length === wrap(width).length) width--;
  return wrap(width);
}
/** 문제의 큰 단어. 단어나 그 옆의 소리 그림을 누르면 발음이 나온다. */
const bigWord = (w) => {
  const lines = balance(w.word, innerWidth < 700 ? 14 : 20);
  return h('p', { class: 's-word', style: `--len:${Math.max(longest(lines), Math.min(w.word.length, 10), 5)}` },
    h('button', { type: 'button', class: 'say', onclick: () => speak(w.word, w.senses[0]?.pos) }, lines.length > 1 ? lines.flatMap((t) => [h('span', null, t), ' ']) : w.word), pron(w));
};
/** 표제어가 들어 있는 첫 예문 */
const usage = (w) => { const re = headwordPattern(w.word); return re && w.ex.find((e) => re.test(e.en)); };
/** 표제어가 들어 있는 예문. make로 그 자리를 바꿔 그린다. */
function exampleOf(w, make) {
  const ex = usage(w);
  return ex && h('p', { class: 'example' }, h('span', { class: 'en' }, markHeadword(ex.en, w.word, make)), ex.ko && h('small', { class: 'ex-ko' }, h('span', null, ex.ko)));
}
const blank = () => h('span', { class: 'blank' });
const inBold = (t) => h('b', null, t);
const meanings = (w) => bySense(w).senses.map((s, _, all) => h('p', { class: 'meaning' }, all.length > 1 && h('i', { class: 'sense-no' }, s.n), posMark(s.pos), h('span', { class: 'ko' }, unbroken(s.ko))));
/** 뜻을 보고 영어를 떠올리는 문제. 뜻이 여러 줄이어도 읽기 좋게 왼쪽으로 맞춘다. */
const byMeaning = (w, hint = true) => h('div', { class: 'prompt' }, meanings(w), hint && exampleOf(w, blank));
const wordList = (rows) => h('div', { class: 'result-list' }, h('ol', null, rows.map(({ w, note, bad, below }) => h('li', { class: `${bad ? 'bad' : ''} ${below ? 'below' : ''}` },
  h('b', null, w.word), h('span', null, briefMeaning(w)), note && h('small', null, note)))));

/** 가려 둔 뜻. 누르면 모두 보인다. */
function hiddenSenses(w, open) {
  return h('div', { class: 'covered', onclick: open }, h('div', { 'aria-hidden': 'true' }, senseList(w)));
}
/** 전체, 북마크, 틀린 단어 가운데 볼 것을 고르는 단추. 고를 것이 없으면 그리지 않는다. */
export const FROM = { all: ['전체', () => true], star: ['북마크', (p) => p.star], wrong: ['틀린 단어', isWrong] };
export const pickFrom = (d, words, from) => words.filter((w) => FROM[from][1](store.wordProgress(d.id, w.id)));
export function fromBar(d, words, from, onpick) {
  const kinds = Object.keys(FROM).map((k) => [k, pickFrom(d, words, k).length]).filter(([k, n]) => n || k === 'all');
  return !d.isSet && kinds.length > 1 && segment('나올 단어', from, kinds.map(([k, n]) => [k, [FROM[k][0], h('small', null, n)]]), onpick);
}
/** 오답 보기를 고를 단어들. 모아 보기나 단어가 몇 개 없는 단어장은 다른 단어장의 단어도 쓴다. */
const rivals = (d) => (d.isSet || d.words.length < 8 ? [...d.words, ...store.decks().flatMap((x) => x.words)] : d.words);
const nothing = (id, text = '이 범위에 단어가 없어요') => ({ mode: 'finish', question: h('h2', { class: 's-title' }, text), actions: [button('돌아가기', () => go(`/d/${id}`), 'primary')] });

// ── 플래시카드 ─────────────────────────────────────────────
// 카드를 누르면 뒤집히고, 오른쪽으로 밀면 알아요, 왼쪽으로 밀면 몰라요.

const PACE = { fast: [1300, 1700], normal: [2100, 2800], slow: [3200, 4600] };   // 자동 재생: 뒤집기까지, 다음 장까지

export function cardsView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const all = scopedWords(d).filter((w) => w.senses.length);
  let from = 'all';
  let words = all;
  let i = 0, open = false;
  let known = new Map();   // 단어 id → 알아요면 true
  let timer = 0;
  let lock = null;
  prepareSpeech(words);

  const tool = (sign, name, run) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': name, title: name, onclick: run }, icon(sign));
  const backBtn = tool('undo', '앞 카드', () => { stop(); move(-1); });
  const playBtn = tool('play', '자동 재생', () => (timer ? stop() : start()));
  const b = board(id, h('h1', null, '플래시카드'), h('div', { class: 'card-tools' }, backBtn, tool('shuffle', '섞기', () => { restart(shuffle(words)); }), playBtn),
    () => [h('div', { class: 'field' }, h('span', null, '카드 앞면'), segment('카드 앞면', prefs.front, [['word', '영어'], ['mean', '뜻']], (v) => { setPref('front', v); open = false; draw(0); })),
      h('div', { class: 'field' }, h('span', null, '자동 재생 빠르기'), segment('자동 재생 빠르기', prefs.pace, [['fast', '빠르게'], ['normal', '보통'], ['slow', '천천히']], (v) => setPref('pace', v)))]);
  b.bar.append(fromBar(d, all, from, (v) => { from = v; restart(pickFrom(d, all, from)); }) || '');

  function move(step, away) {
    const to = Math.min(Math.max(i + step, 0), words.length);
    if (to === i) return;
    i = to;
    open = false;
    draw(step, away);
  }
  function turn() {
    const el = card;
    flip(el, () => {
      if (el !== card) return;   // 뒤집는 사이에 다음 장으로 넘어갔다
      open = !open;
      el.replaceChildren(...face(words[i]));
      el.scrollTop = 0;
      b.act.replaceChildren(...buttons());
    });
  }
  const sort = (yes, away) => { known.set(words[i].id, yes); store.recordStudy(id, words[i].id); move(1, away); };
  function restart(list) { stop(); words = list; i = 0; open = false; known = new Map(); draw(); }

  // 자동 재생: 읽어 주고, 뒤집고, 다음 장으로 넘긴다. 그동안 화면이 꺼지지 않게 한다.
  function start() {
    if (i >= words.length) return;
    navigator.wakeLock?.request('screen').then((x) => { timer ? lock = x : x.release(); }, () => {});
    const step = () => {
      if (!b.el.isConnected || i >= words.length) { stop(); return; }
      const [toTurn, toNext] = PACE[prefs.pace];
      if (!open) { speak(words[i].word, words[i].senses[0]?.pos); timer = setTimeout(() => { if (!open && b.el.isConnected) turn(); timer = setTimeout(() => { move(1); step(); }, toNext); }, toTurn); }
      else timer = setTimeout(() => { move(1); step(); }, toNext);
    };
    step();
    b.act.replaceChildren(...buttons());
    drawTools();
  }
  function stop() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    lock?.release();
    lock = null;
    if (i < words.length) b.act.replaceChildren(...buttons());
    drawTools();
  }
  function drawTools() {
    playBtn.replaceChildren(icon(timer ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', timer ? '자동 재생 멈추기' : '자동 재생');
    playBtn.title = playBtn.getAttribute('aria-label');
    playBtn.setAttribute('aria-pressed', String(!!timer));
    backBtn.disabled = i === 0;
  }

  let card;
  const face = (w) => (open ? [bigWord(w), senseList(w)] : prefs.front === 'mean' ? [byMeaning(w)] : [bigWord(w)]);
  const buttons = () => (timer ? [button('멈추기', stop)]
    : open ? [button('몰라요', () => sort(false), 'no', 'Space'), button('알아요', () => sort(true), 'primary', 'Enter')] : [button(prefs.front === 'mean' ? '단어 보기' : '뜻 보기', turn, 'primary', 'Space')]);

  function draw(step = 1, away) {
    const total = words.length;
    b.progress(Math.min(i, total), total, i < total ? `${i + 1} / ${total}` : '');
    if (!total) { b.show(nothing(id)); return; }
    if (i >= total) {
      stop();
      const unknown = words.filter((w) => known.get(w.id) === false);
      b.show({
        mode: 'finish',
        question: [doneMark(), h('h2', { class: 's-title' }, '끝까지 봤어요'), h('p', { class: 's-sub' }, unknown.length ? `${total}단어 중 ${unknown.length}단어가 아직 헷갈려요.` : known.size === total ? `${total}단어를 모두 알고 있어요.` : `${total}단어를 넘겨 봤어요.`)],
        answer: wordList([...unknown, ...words.filter((w) => !unknown.includes(w))].map((w) => ({ w, bad: unknown.includes(w), note: unknown.includes(w) && '몰라요' }))),
        actions: [button('처음부터', () => restart(pickFrom(d, all, from))), unknown.length > 0 ? button(`모르는 ${unknown.length}단어만 다시`, () => restart(unknown), 'primary') : button('돌아가기', () => go(`/d/${id}`), 'primary')],
      });
      return;
    }
    const w = words[i];
    card = h('div', { class: 'flash' }, face(w));
    draggable(card);
    b.show({ mode: 'cards', move: step, away, word: w, question: card, actions: buttons() });
    drawTools();
  }

  /** 누르면 뒤집고, 옆으로 밀면 카드가 손가락을 따라오다가 넘어간다. */
  function draggable(el) {
    let at = null;
    let dx = 0;
    let swiped = false;   // 밀고 나서 따라오는 클릭은 뒤집기로 치지 않는다
    const place = (x) => { dx = x; el.style.transform = x ? `translateX(${x}px) rotate(${x / 28}deg)` : ''; el.dataset.side = Math.abs(x) < 40 ? '' : x > 0 ? '알아요' : '몰라요'; };
    const drop = (e) => {
      if (!at) return;
      const fast = Math.abs(dx) > 30 && Math.abs(dx) / (performance.now() - at.t) > 0.6;
      const moved = at.moved;
      at = null;
      if (e.type === 'pointerup' && moved && (Math.abs(dx) > 96 || fast)) { stop(); sort(dx > 0, dx > 0 ? 260 : -260); return; }
      const back = dx;
      place(0);
      if (back) play(el, [{ transform: `translateX(${back}px) rotate(${back / 28}deg)` }, { transform: 'none' }], { ms: 420, ease: 'cubic-bezier(.3, 1.4, .5, 1)' });
    };
    el.addEventListener('pointerdown', (e) => { swiped = false; if (e.button || e.target.closest('button, .ex-ko') || e.clientX < 22) return; at = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; });
    el.addEventListener('pointermove', (e) => {
      if (!at) return;
      const x = e.clientX - at.x;
      if (!at.moved) {
        if (Math.abs(x) < 10) return;
        if (Math.abs(e.clientY - at.y) > Math.abs(x)) { at = null; return; }   // 위아래로 읽는 중
        at.moved = swiped = true;
        el.setPointerCapture(e.pointerId);
      }
      place(x);
    });
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('click', (e) => { if (!swiped && !e.target.closest('button, .ex-ko')) { stop(); turn(); } });
  }

  setKeys((e) => {
    if (i >= words.length || typing(e)) return;
    if (timer && !onButton(e)) { if (/^(Arrow(Left|Right)|Enter| )$/.test(e.key)) { e.preventDefault(); stop(); } return; }
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (open) answerKey(e, () => sort(false), () => sort(true));
    else if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !onButton(e)) { e.preventDefault(); turn(); }
  });
  draw();
  return b.el;
}

// ── 쓰기 칸 ────────────────────────────────────────────────

const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;
const inputProps = { type: 'text', class: 'spell', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' };

/**
 * 영어 쓰기. 몇 글자인지는 알려 주지 않는다.
 * hints가 참이면 힌트 단추가 있어서 누를 때마다 앞 글자를 하나씩, 세 번까지 알려 준다.
 */
function englishBox(w, hints = false) {
  const input = h('input', { ...inputProps, lang: 'en', 'aria-label': '영어 단어 입력', placeholder: '영어로 쓰세요' });
  const most = Math.min(3, w.word.length - 1);
  let used = 0;
  const clue = h('p', { class: 'clue', role: 'status' });
  const more = h('button', { class: 'btn small', type: 'button', onclick: () => {
    used++;
    clue.replaceChildren('앞 글자 ', h('b', null, w.word.slice(0, used)));
    label();
    rise([clue], { y: 10 });
    input.focus();
  } });
  const label = () => { more.disabled = used >= most; more.replaceChildren(more.disabled ? '힌트를 다 봤어요' : `힌트 ${used ? '더 ' : ''}보기`, more.disabled ? '' : h('small', null, `${most - used}번 남음`)); };
  label();
  const tip = h('p', { class: 'hint', role: 'status' });
  input.addEventListener('input', () => { tip.textContent = HANGUL.test(input.value) ? '한글로 입력되고 있어요. 한/영 키를 눌러 주세요.' : ''; });
  return {
    input, el: h('div', { class: 'spell-box' }, input, tip, hints && most > 0 && h('div', { class: 'hints' }, clue, more)), value: () => input.value.trim(),
    hinted: () => used > 0,
    /** 정답을 흐리게 깔아 따라 쓰게 한다. */
    trace() { input.value = ''; input.placeholder = w.word; input.focus(); },
  };
}

function koreanBox(w) {
  const how = meaningParts(w).length < 2 || (prefs.need === 'each' && w.senses.length < 2) ? '뜻을 쓰세요'
    : { one: '뜻을 하나만 써도 돼요', each: '번호마다 하나씩, 쉼표로 나눠 쓰세요', all: '모든 뜻을 쉼표로 나눠 쓰세요' }[prefs.need];
  const input = h('input', { ...inputProps, lang: 'ko', 'aria-label': `뜻 입력. ${how}`, placeholder: how });
  return { input, el: h('div', { class: 'spell-box' }, input), value: () => input.value.trim() };
}

// ── 3단계 반복 ─────────────────────────────────────────────

// 테스트에서 틀린 단어만 모아 학습할 때 쓰는 임시 구간. 주소는 /learn/1/w
let wrongOnly = { id: '', ids: [] };

/** 번호가 붙은 보기 하나 */
const pickable = (i, onclick, text) => h('button', { type: 'button', class: 'choice', onclick: settled(onclick) }, h('kbd', null, i + 1), h('span', null, text));

/** 구간 줄: 구간마다 이 단계를 끝냈는지 보여준다. 구간이 하나뿐이면 그리지 않는다. */
function sectionBar(id, no, list, now, passed) {
  if (list.length < 2 && now !== 'w') return '';
  const nav = h('nav', { class: 'sections', 'aria-label': '학습 구간' },
    now === 'w' && h('a', { class: 'section', href: `#/d/${id}/learn/${no}/w`, 'aria-current': 'true' }, '틀린 단어'),
    list.map((s, i) => {
      const done = s.words.length > 0 && s.words.every(passed);
      return h('a', { class: `section ${done ? 'done' : ''}`, href: `#/d/${id}/learn/${no}/${i + 1}`, 'aria-current': i === now ? 'true' : null, 'aria-label': `${sectionName(i + 1)}${done ? ', 완료' : ''}` }, sectionName(i + 1), done && icon('check'));
    }));
  thumb(nav, '구간', '[aria-current]');
  return nav;
}

export function learnView(id, stageNo, sectionNo) {
  const d = store.deck(id);
  if (!d) return missing();
  const no = Number(stageNo);
  const others = rivals(d);
  const passed = (w) => store.passed(d, w.id, no);
  const list = sections(scopedWords(d).filter((w) => w.senses.length), sectionSize());
  const missedWords = wrongOnly.id === id ? d.words.filter((w) => wrongOnly.ids.includes(w.id)) : [];
  // 구간을 고르지 않았으면 아직 안 끝난 첫 구간부터 한다.
  const now = sectionNo === 'w' && missedWords.length ? 'w'
    : Number(sectionNo) >= 1 && Number(sectionNo) <= list.length ? Number(sectionNo) - 1
      : Math.max(0, list.findIndex((s) => !s.words.every(passed)));
  const scope = now === 'w' ? missedWords : list[now].words;
  const here = now === 'w' ? 'w' : now + 1;
  const left = scope.filter((w) => !passed(w));
  const before = scope.length - left.length;
  const queue = new LoopQueue(shuffle(left));
  const misses = new Map();
  const helped = new Set();   // 힌트를 보고 맞힌 단어
  let keys = null;
  let timer = 0;

  const tabs = h('nav', { class: 's-tabs', 'aria-label': '학습 단계' }, STAGE_NAMES.map((name, i) => h('a', { href: `#/d/${id}/learn/${i + 1}/${here}`, 'aria-current': i + 1 === no ? 'page' : null }, name)));
  thumb(tabs, '학습 단계', '[aria-current]');
  const speeds = h('div', { class: 'field', hidden: !prefs.auto }, h('span', null, '넘어가는 빠르기'),
    segment('넘어가는 빠르기', prefs.speed, [['fast', '빠르게'], ['normal', '보통'], ['slow', '천천히']], (v) => setPref('speed', v)));
  const resize = () => { const path = `/d/${id}/learn/${no}`; location.hash.slice(1) === path ? refresh() : go(path); };
  const word = (text) => h('span', null, text, h('span', { class: 'pc-only' }, ' 쓰기'));
  const b = board(id, tabs,
    [list.length > 1 && h('span', { class: 'pc-only' }, sizeSelect(resize)), no === 3 && segment('쓸 것', prefs.write, [['en', word('영어')], ['ko', word('뜻')]], (v) => { setPref('write', v); draw(); })],
    () => [h('div', { class: 'field phone-only' }, h('span', null, '한 구간의 단어 수'), sizeSelect(() => { document.querySelector('dialog.pop')?.close(); resize(); })), no > 1 && toggleRow('맞히면 자동으로 넘어가기', 'auto', () => { speeds.hidden = !prefs.auto; }), no > 1 && speeds,
      no === 2 && toggleRow('뜻 여러 개 고르기', 'multi', draw),
      no === 3 && h('div', { class: 'field' }, h('span', null, '뜻 쓰기 정답'),
        segment('뜻 쓰기 정답', prefs.need, [['one', '하나만'], ['each', '번호마다'], ['all', '모두']], (v) => { setPref('need', v); if (prefs.write === 'ko') draw(); })),
      no > 1 && toggleRow('발음 자동으로 듣기', 'sound', () => {}),
      no < 3 && toggleRow('맞고 틀릴 때 효과음', 'fx', () => {})]);

  const pass = () => { const w = queue.current; store.pass(d, w.id, no, !misses.has(w.id) && !helped.has(w.id)); queue.pass(); draw(); };
  const fail = () => { queue.fail(); draw(); };
  const say = (w) => { if (prefs.sound) speak(w.word, w.senses[0]?.pos); };
  const ring = (kind) => { if (prefs.fx) chime(kind); };
  /** 맞힌 다음. '다음'을 누르거나, 설정에 따라 잠시 뒤 저절로 넘어간다. */
  function passSoon(more = 0, done = pass) {
    let gone = false;
    const next = () => { if (gone) return; gone = true; clearTimeout(timer); done(); };
    b.actions(button('다음', next, 'primary', 'Enter'));
    keys = (e) => { if (e.key === 'Enter' && !e.repeat && !onButton(e)) { e.preventDefault(); next(); } };
    if (prefs.auto) timer = setTimeout(next, { fast: 350, normal: 750, slow: 1900 }[prefs.speed] + more);
  }
  const wrong = () => { const w = queue.current; misses.set(w.id, (misses.get(w.id) || 0) + 1); store.recordAnswer(id, w.id, false); };

  function draw() {
    clearTimeout(timer);
    keys = null;
    b.progress(before + queue.done, scope.length);
    b.bar.replaceChildren(sectionBar(id, no, list, now, passed));
    if (!scope.length) { b.show(nothing(id)); return; }
    const w = queue.current;
    prepareSpeech([...queue.queue, ...scopedWords(d)]);   // 지금 단어와 다음 단어의 소리부터 만든다
    if (w) [memorize, recall, prefs.write === 'ko' ? writeMeaning : spell][no - 1](w); else finish();
  }

  function finish() {
    const next = now === 'w' ? null : list[now + 1];
    // 모아 보기는 하던 단계로, 단어장은 암기부터 다시 한다.
    const again = () => { store.resetStages(id, scope.map((x) => x.id)); const path = `/d/${id}/learn/${d.isSet ? no : 1}/${here}`; location.hash.slice(1) === path ? refresh() : go(path); };
    const part = now === 'w' || list.length < 2 ? '' : sectionName(now + 1);
    const name = now === 'w' ? '틀린 단어' : part || scopeOf(d) || (d.isSet ? d.name : '');
    const nextPart = (stage) => next && [`${sectionName(now + 2)} ${STAGE_NAMES[stage - 1]}`, `/d/${id}/learn/${stage}/${now + 2}`];
    const nextStage = no < 3 && [`${part} ${STAGE_NAMES[no]}`.trim(), `/d/${id}/learn/${no + 1}/${here}`];
    // 맨 끝이 가장 하고 싶은 일이다. 단어장은 한 구간을 스펠까지 끝내고, 모아 보기는 다음 구간으로 간다.
    const buttons = [button('처음부터', again), ...(d.isSet ? [nextStage, nextPart(no) || ['홈으로', '/']]
      : no < 3 ? [nextPart(no), nextStage] : [nextPart(1) || ['테스트', `/d/${id}/test`]])
      .filter(Boolean).map(([text, path]) => button(text, () => go(path)))];
    buttons.at(-1).classList.add('primary');
    b.show({
      mode: 'finish',
      question: [doneMark(), h('h2', { class: 's-title' }, `${name} ${STAGE_NAMES[no - 1]} 완료`.trim()),
        h('p', { class: 's-sub' }, misses.size ? `${scope.length}단어 가운데 ${misses.size}단어를 틀렸다가 다시 맞혔어요.` : `${scope.length}단어를 모두 통과했어요.`)],
      answer: wordList([...scope].sort((x, y) => (misses.get(y.id) || 0) - (misses.get(x.id) || 0)).map((w) => ({ w, bad: misses.has(w.id), note: misses.has(w.id) && `${misses.get(w.id)}번 틀림` }))),
      actions: buttons,
    });
  }

  function memorize(w) {
    const base = { question: bigWord(w), word: w };
    const no_ = () => { ring('wrong'); wrong(); fail(); };
    const yes = () => { ring('right'); pass(); };
    const open = () => {
      b.show({ ...base, mode: 'question', move: 0, answer: senseList(w), actions: [button('모르겠어요', no_, 'no', 'Space'), button('알아요', yes, 'primary', 'Enter')] });
      keys = (e) => answerKey(e, no_, yes);
    };
    b.show({ ...base, mode: 'question', answer: hiddenSenses(w, open), actions: [button('뜻 확인', open, 'primary', 'Space')] });
    keys = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !onButton(e)) { e.preventDefault(); open(); } };
  }

  const picking = (w, buttons, note) => ({
    question: [bigWord(w), exampleOf(w, inBold)], word: w,
    answer: [note && h('p', { class: 'hint center' }, note), h('div', { class: 'choices' }, buttons)],
  });
  /** 보기마다 결과를 적는다. 맞혔으면 넘어가고, 틀렸으면 뜻과 예문을 모두 펼친다. */
  function settle(w, buttons, marks) {
    const ok = marks.includes('right') && !marks.some((m) => m === 'wrong' || m === 'missing');
    ring(ok ? 'right' : 'wrong');
    buttons.forEach((x, i) => {
      x.disabled = true;
      x.removeAttribute('aria-pressed');
      const [look, text, sign] = { right: ['right', '정답', 'check'], answer: ['right', '정답', 'check'], missing: ['right missing', '이것도 정답이에요'], wrong: ['wrong', '정답이 아니에요', 'cross'] }[marks[i]] || ['off'];
      x.classList.add(...look.split(' '));
      if (text) x.append(h('em', null, text), sign ? icon(sign) : '');
    });
    if (ok) { buttons.forEach((x, i) => marks[i] === 'right' && pop(x.lastChild)); passSoon(); return; }
    wrong();
    b.show({ mode: 'question missed', move: 0, question: [bigWord(w), senseList(w)], word: w, answer: h('div', { class: 'choices' }, buttons), actions: [button('다음', fail, 'primary', 'Enter')] });
    keys = (e) => { if (e.key === 'Enter' && !e.repeat && !onButton(e)) fail(); };
    rise(b.el.querySelectorAll('.s-q .sense'), { y: 14 });
    buttons.forEach((x, i) => marks[i] === 'wrong' && shake(x));
    b.act.lastChild.focus();
  }

  function recall(w) {
    say(w);
    if (prefs.multi) { recallMany(w); return; }
    const choices = makeChoices(w, others);
    const choose = (i) => {
      if (!choices[i] || buttons[i].disabled) return;
      settle(w, buttons, choices.map((c, j) => (c === w ? (i === j ? 'right' : 'answer') : i === j ? 'wrong' : '')));
    };
    const buttons = choices.map((c, i) => pickable(i, () => choose(i), briefMeaning(c)));
    const giveUp = () => settle(w, buttons, choices.map((c) => (c === w ? 'answer' : '')));
    b.show({ mode: 'question', ...picking(w, buttons), actions: [button('모르겠어요', settled(giveUp), 'no', 'Space')] });
    keys = (e) => {
      if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (e.key === ' ' && !e.repeat && !onButton(e)) { e.preventDefault(); giveUp(); }
    };
  }

  /** 뜻을 하나씩 쪼갠 보기에서 맞는 뜻을 모두 고른다. */
  function recallMany(w) {
    const parts = makeParts(w, others);
    const on = (x) => x.getAttribute('aria-pressed') === 'true';
    const toggle = (i) => {
      if (!parts[i] || buttons[i].disabled) return;
      buttons[i].setAttribute('aria-pressed', String(!on(buttons[i])));
      done.disabled = !buttons.some(on);
    };
    const buttons = parts.map((c, i) => pickable(i, () => toggle(i), c.text));
    buttons.forEach((x) => x.setAttribute('aria-pressed', 'false'));
    const check = () => { if (!done.disabled) settle(w, buttons, parts.map((c, i) => (c.right ? (on(buttons[i]) ? 'right' : 'missing') : on(buttons[i]) ? 'wrong' : ''))); };
    const done = button('확인', check, 'primary', 'Enter');
    done.disabled = true;
    b.show({ mode: 'question many', ...picking(w, buttons, ['맞는 뜻 ', h('b', null, `${parts.filter((c) => c.right).length}개`), '를 고르세요']), actions: [done] });
    keys = (e) => {
      if (/^\d$/.test(e.key)) toggle((Number(e.key) || 10) - 1);
      else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); check(); }
    };
  }

  /** 쓰기 문제의 공통 틀. 아래 단추와 입력 칸을 한 양식으로 묶는다. */
  function writing({ question, word, box, extra, onsubmit, giveUp }) {
    const form = h('form', { id: 'write', onsubmit: (e) => { e.preventDefault(); onsubmit(); } }, extra, box.el);
    b.show({ mode: 'question', question, word, answer: form, actions: [button('모르겠어요', settled(giveUp), 'no'), h('button', { class: 'btn primary', form: 'write' }, '확인', h('kbd', null, 'Enter'))] });
    box.input.focus();
    return form;
  }

  /** 뜻을 보고 영어 쓰기. 틀리면 정답을 따라 써야 넘어간다. */
  function spell(w) {
    const box = englishBox(w, true);
    const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
    let missed = false;
    const reveal = () => {
      const mine = box.value();
      if (!missed) { missed = true; wrong(); say(w); b.act.querySelector('.no')?.remove(); }
      if (mine) shake(box.input);
      form.classList.add('missed');
      feedback.replaceChildren(...[mine ? h('p', { class: 'nope' }, '정답이 아니에요 ', h('s', null, mine)) : h('p', { class: 'mine' }, '정답'), h('p', { class: 'answer' }, w.word, pron(w)), h('p', { class: 'hint' }, '한 번 따라 쓰면 다음으로 넘어가요.')]);
      box.trace();
    };
    const form = writing({
      question: byMeaning(w), word: w, box, extra: feedback, giveUp: reveal,
      onsubmit: () => {
        if (!box.input.value.trim()) { box.input.focus(); return; }
        const ok = checkSpelling(w.word, box.value());
        if (ok && missed) { fail(); return; }
        if (!ok) { reveal(); return; }
        box.input.disabled = true;
        form.classList.add('right');
        pop(box.input);
        say(w);
        if (!box.hinted()) { passSoon(); return; }
        helped.add(w.id);
        // 힌트를 보고 맞힌 단어는 통과시키지 않고 3개 뒤에 다시 낸다.
        const gap = Math.min(3, queue.queue.length - 1);
        feedback.replaceChildren(h('p', { class: 'hint' }, gap ? `힌트를 봤으니 ${gap}개 뒤에 다시 나와요.` : '힌트를 봤으니 한 번 더 나와요.'));
        passSoon(500, () => { queue.fail(3); draw(); });
      },
    });
  }

  /** 영어를 보고 뜻 쓰기. 하나만 써도 되는지, 모두 써야 하는지는 설정을 따른다. */
  function writeMeaning(w) {
    say(w);
    const box = koreanBox(w);
    const base = { question: [bigWord(w), exampleOf(w, inBold)], word: w };
    const reveal = ({ hit, wrong: bad, left }) => {
      wrong();
      const says = hit.length
        ? [h('p', { class: 'nope' }, '뜻을 덜 썼어요'), h('p', { class: 'mine' }, '빠진 뜻 ', h('b', null, left.join(', ')))]
        : bad.length > 0 && [h('p', { class: 'nope' }, '정답이 아니에요 ', h('s', null, bad.join(', ')))];
      b.show({ ...base, question: bigWord(w), mode: 'question missed-ko', move: 0, answer: h('div', { class: 'mine-box' }, says, senseList(w)), actions: [button('다음', fail, 'primary', 'Enter')] });
      keys = (e) => { if (e.key === 'Enter' && !e.repeat && !onButton(e)) fail(); };
      shake(b.el.querySelector('.nope'));
      b.act.lastChild.focus();
    };
    const form = writing({
      ...base, box, giveUp: () => reveal({ hit: [], wrong: [], left: [] }),
      onsubmit: () => {
        if (!box.value()) { box.input.focus(); return; }
        const grade = gradeMeaning(w, box.value(), prefs.need);
        if (!grade.ok) { reveal(grade); return; }
        box.input.disabled = true;
        form.classList.add('right');
        form.append(h('div', { class: 'also' }, meanings(w)));
        pop(box.input);
        rise(form.querySelectorAll('.also'));
        passSoon(400);
      },
    });
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  queueMicrotask(() => b.el.isConnected && b.el.querySelector('.spell')?.focus());
  draw();
  return b.el;
}

// ── 테스트 ──────────────────────────────────────────────────

const TEST_KEY = 'wordcard:test';
const TYPES = [['choice', '뜻 고르기'], ['word', '단어 고르기'], ['spell', '단어 쓰기'], ['listen', '듣고 쓰기'], ['blank', '빈칸 채우기']].filter(([k]) => k !== 'listen' || canSpeak);
const testOptions = { types: ['choice'], count: 20, order: 'random' };
try {
  const saved = JSON.parse(localStorage.getItem(TEST_KEY));
  // 예전에는 유형을 하나만 고를 수 있었다.
  if (saved && !saved.types) saved.types = { spell: ['spell'], mix: ['choice', 'spell'] }[saved.type] || ['choice'];
  Object.assign(testOptions, saved);
  testOptions.types = TYPES.map(([k]) => k).filter((k) => testOptions.types.includes(k));
} catch { /* 처음이면 기본값 */ }
if (!testOptions.types.length) testOptions.types = ['choice'];
const setTest = (key, value) => { testOptions[key] = value; localStorage.setItem(TEST_KEY, JSON.stringify(testOptions)); };
/** 빈칸 문제는 표제어가 들어 있는 예문이 있어야 낼 수 있다. */
const fits = (w, type) => type !== 'blank' || !!usage(w);

export function testView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const all = scopedWords(d).filter((w) => w.senses.length);
  const isStarred = (w) => store.wordProgress(id, w.id).star;
  const others = rivals(d);
  let from = 'all';
  let count = 0;
  let keys = null;
  const b = board(id, h('h1', null, '테스트'));
  const pool = () => pickFrom(d, all, from).filter((w) => testOptions.types.some((t) => fits(w, t)));

  function setup() {
    keys = null;
    const title = h('h2', { class: 's-title' });
    const rows = h('div', { class: 'set-rows' });
    const start = button('테스트 시작', run, 'primary');
    const row = (name, el) => el && h('div', { class: 'set-row' }, h('h3', null, name), el);
    const draw = () => {
      const n = pool().length;
      const counts = [10, 20, 30].filter((x) => x < n);
      // 저장해 둔 문항 수보다 단어가 적으면 전체를 낸다.
      count = counts.includes(testOptions.count) ? testOptions.count : 0;
      title.textContent = n ? `${count || n}문제를 풀어볼까요?` : '낼 수 있는 문제가 없어요';
      start.disabled = !n;
      rows.replaceChildren(...[
        row('문제 유형', h('div', { class: 'chips', role: 'group', 'aria-label': '문제 유형' }, TYPES.map(([k, name]) => chip(name, testOptions.types.includes(k), (on) => {
          const next = TYPES.map(([x]) => x).filter((x) => (x === k ? on : testOptions.types.includes(x)));
          if (!next.length) return false;
          setTest('types', next);
          draw();
        })))),
        row('나올 단어', fromBar(d, all, from, (v) => { from = v; draw(); })),
        row('문항 수', counts.length > 0 && segment('문항 수', count, [...counts.map((x) => [x, String(x)]), [0, `전체 ${n}`]], (v) => { setTest('count', v); draw(); })),
        row('순서', segment('순서', testOptions.order, [['random', '랜덤'], ['order', '단어장 순서'], ['star', '북마크 먼저']], (v) => setTest('order', v))),
      ].filter(Boolean));
    };
    const history = d.isSet ? [] : store.tests(id).slice(0, 5);
    b.progress(0, 0);
    b.show({
      mode: 'setup',
      question: [title, h('p', { class: 's-sub' }, [d.name, scopeOf(d)].filter(Boolean).join(', ')),
        history.length > 0 && h('section', { class: 'history' }, h('h3', null, '지난 점수'), h('ul', null, history.map((t) => h('li', null, h('b', null, t.right, h('small', null, ` / ${t.total}`)),
          h('span', null, `${t.group || '전체'}, ${new Date(t.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}`)))))],
      answer: rows, actions: [start],
    });
    draw();
  }

  function run() {
    const words = pickQuestions(pool(), testOptions.order, count, isStarred);
    const kinds = dealTypes(words, testOptions.types, fits);
    prepareSpeech(words);
    const wrong = [];
    let i = 0;
    const next = (ok, given) => {
      if (!ok) wrong.push({ w: words[i], given });
      store.recordAnswer(id, words[i].id, ok, true);
      i++;
      i < words.length ? ask() : result();
    };
    const ask = () => {
      const w = words[i];
      const type = kinds[i];
      b.progress(i, words.length, `${i + 1} / ${words.length}`);
      if (type === 'spell' || type === 'listen') { write(w, type); return; }
      const choices = makeChoices(w, others);
      const text = type === 'choice' ? briefMeaning : (c) => c.word;
      const choose = (c) => next(c === w, text(c));
      b.show({
        mode: 'question',
        question: type === 'choice' ? [bigWord(w), exampleOf(w, inBold)] : type === 'word' ? byMeaning(w, false) : cloze(w),
        answer: h('div', { class: `choices ${type === 'choice' ? '' : 'english'}` }, choices.map((c, n) => pickable(n, () => choose(c), text(c)))),
      });
      keys = (e) => { const c = /^[1-4]$/.test(e.key) && choices[e.key - 1]; if (c) choose(c); };
    };
    const cloze = (w) => { const ex = usage(w); return h('div', { class: 'gapped' }, h('p', null, markHeadword(ex.en, w.word, blank)), ex.ko && h('small', null, ex.ko)); };
    function write(w, type) {
      keys = null;
      const box = englishBox(w);
      const say = () => speak(w.word, w.senses[0]?.pos);
      b.show({
        mode: 'question', question: type === 'spell' ? byMeaning(w) : h('div', { class: 'listen' }, h('button', { type: 'button', 'aria-label': '다시 듣기', onclick: () => { say(); box.input.focus(); } }, icon('sound')), h('p', null, '들리는 단어를 쓰세요')),
        answer: h('form', { id: 'write', onsubmit: (e) => { e.preventDefault(); next(checkSpelling(w.word, box.value()), box.value()); } }, box.el),
        actions: [h('button', { class: 'btn primary', form: 'write' }, '다음', h('kbd', null, 'Enter'))],
      });
      if (type === 'listen') say();
      box.input.focus();
    }
    const result = () => {
      keys = null;
      const right = words.length - wrong.length;
      if (!d.isSet) store.addTest(id, { type: testOptions.types.join('+'), group: scopeOf(d), total: words.length, right });
      b.progress(0, 0);
      const score = h('b', null, right);
      b.show({
        mode: 'finish',
        question: [!wrong.length && doneMark(), h('p', { class: 's-score' }, score, ` / ${words.length}`), h('p', { class: 's-sub' }, wrong.length ? `${wrong.length}단어를 틀렸어요.` : '모두 맞혔어요.')],
        answer: wordList((wrong.length ? wrong : words.map((w) => ({ w }))).map(({ w, given }) => ({ w, bad: wrong.length > 0, below: true, note: wrong.length > 0 && (given ? `내 답: ${given}` : '답을 쓰지 않음') }))),
        actions: [button('다시 테스트', setup), wrong.length > 0 ? button('틀린 단어 학습', () => {
          wrongOnly = { id, ids: wrong.map((x) => x.w.id) };
          store.resetStages(id, wrongOnly.ids);
          go(`/d/${id}/learn/1/w`);
        }, 'primary') : button('돌아가기', () => go(`/d/${id}`), 'primary')],
      });
      countUp(score, right);
    };
    ask();
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  if (all.length) setup(); else b.show(nothing(id, '문제를 낼 단어가 없어요'));
  return b.el;
}

learnView.white = testView.white = true;
