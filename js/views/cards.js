// 플래시카드. 카드를 누르면 뒤집히고, 오른쪽으로 밀면 알아요, 왼쪽으로 밀면 몰라요.
import { h, icon, go, speak, senseList, setKeys, segment, prefs, setPref, prepareSpeech } from '../ui.js';
import { flip, play } from '../motion.js';
import * as store from '../store.js';
import { shuffle, meaningParts } from '../quiz.js';
import { scopedWords } from '../scope.js';
import { missing } from './deck.js';
import { board, button, typing, onButton, answerKey, doneMark, bigWord, byMeaning, wordList, pickFrom, fromBar, nothing } from './board.js';

const PACE = { fast: [1300, 1700], normal: [2100, 2800], slow: [3200, 4600] };   // 자동 재생: 뒤집기까지, 다음 장까지

export function cardsView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const all = scopedWords(d).filter((w) => w.senses.length);
  let from = 'all';
  let words = all;
  let i = 0, open = false;
  let round = 1;
  let known = new Map();   // 단어 id → 알아요면 true
  let timer = 0;
  let lock = null;
  prepareSpeech(words);

  const tool = (sign, name, run) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': name, title: name, onclick: run }, icon(sign));
  const backBtn = tool('undo', '앞 카드', () => { stop(); move(-1); });
  const playBtn = tool('play', '자동 재생', () => (timer ? stop() : start()));
  const b = board(id, h('h1', null, '플래시카드'), {
    options: h('div', { class: 'card-tools' }, backBtn, tool('shuffle', '섞기', () => { restart(shuffle(words)); }), playBtn),
    settings: () => [h('div', { class: 'field' }, h('span', null, '카드 앞면'), segment('카드 앞면', prefs.front, [['word', '영어'], ['mean', '뜻']], (v) => { setPref('front', v); open = false; draw(0); })),
      h('div', { class: 'field' }, h('span', null, '자동 재생 빠르기'), segment('자동 재생 빠르기', prefs.pace, [['fast', '빠르게'], ['normal', '보통'], ['slow', '천천히']], (v) => setPref('pace', v)))],
    onloop: () => { if (words.length && i >= words.length) restart(pickFrom(d, all, from)); },
  });
  b.bar.append(fromBar(d, all, from, (v) => { from = v; restart(pickFrom(d, all, from)); }) || '');

  function move(step, away) {
    const to = Math.min(Math.max(i + step, 0), words.length);
    if (to === i) return;
    i = to;
    open = false;
    // 계속 반복하는 중이면 끝까지 본 뒤 첫 장으로 돌아간다.
    if (i === words.length && prefs.loop) { i = 0; round++; known = new Map(); b.spin(); }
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
  function restart(list) { stop(); words = list; i = 0; round = 1; open = false; known = new Map(); draw(); }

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
  const buttons = () => {
    if (timer) return [button('멈추기', stop)];
    const n = prefs.front === 'mean' ? 1 : meaningParts(words[i], prefs.know).length;   // 떠올려야 하는 뜻의 수
    return open ? [button('몰라요', () => sort(false), 'no', 'Space'), button(n > 1 ? '다 알아요' : '알아요', () => sort(true), 'primary', 'Enter')]
      : [button(prefs.front === 'mean' ? '단어 보기' : n > 1 ? `뜻 ${n}개 보기` : '뜻 보기', turn, 'primary', 'Space')];
  };

  function draw(step = 1, away) {
    const total = words.length;
    b.progress(Math.min(i, total), total, i < total ? `${i + 1} / ${total}` : '', round);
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
