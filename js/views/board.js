// 공부 화면의 틀과 조각. 플래시카드, 3단계 학습, 테스트가 함께 쓴다.
//
// 위에서부터 머리글, 구간, 진행 줄, 문제, 답, 화면 아래에 떠 있는 단추 순서다.
import { h, icon, posMark, unbroken, go, soundButton, starButton, speak, markHeadword, setKeys, segment, prefs, setPref, eyeToggle, toggleRow, popover, voiceSelect, sizeRows } from '../ui.js';
import { rise, slide, pop, sendAway, play } from '../motion.js';
import * as store from '../store.js';
import { isWrong } from '../review.js';
import { bySense, briefMeaning } from '../word.js';
import { usedIn } from '../course.js';

export const button = (text, onclick, cls = '', key) => h('button', { type: 'button', class: `btn ${cls}`, onclick }, text, key && h('kbd', null, key));
export const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
export const onButton = (e) => e.target.closest?.('button, a, summary');
/** 뜻을 편 다음: 스페이스는 몰라요, 엔터는 알아요. 누르고 있는 동안 여러 장이 넘어가지 않게 한 번만 받는다. */
export function answerKey(e, no, yes) {
  const pick = { ' ': no, 1: no, Enter: yes, 2: yes }[e.key];
  if (!pick || e.repeat || onButton(e)) return;
  e.preventDefault();
  pick();
}
/** 이 키들을 누르면 run. 단추에 초점이 있으면 그 단추가 눌리게 둔다. */
export const onKey = (keys, run) => (e) => { if (keys.includes(e.key) && !e.repeat && !onButton(e)) { e.preventDefault(); run(); } };
/** '다음'을 누르려는 순간에 화면이 저절로 넘어가면 새 문제가 눌린다. 막 넘어온 직후의 손가락은 받지 않는다. */
export const settled = (fn) => { const born = performance.now(); return (e) => { if (!e.detail || performance.now() - born > 260) fn(); }; };

/** 머리글 옆에서 보이거나 숨기는 것: 설정 이름, 화면에 쓰는 이름, 숨겼을 때 화면에 붙는 클래스 */
const EYES = { ex: ['예문', 'no-ex'], ko: ['예문 해석', 'no-ko'], exKo: ['해석', 'no-gko'] };

/**
 * 공부 화면의 틀.
 * @param head 맨 위, 뒤로 가기 옆에 놓을 것 (제목이나 단계 탭)
 * @param options 그 화면에만 있는 고르기 단추
 * @param settings 오른쪽 위 설정 단추를 누르면 나오는 줄들
 * @param eyes 보이거나 숨길 수 있는 것들. EYES의 이름
 * @param onloop 있으면 진행 줄에 '계속 반복' 단추를 두고, 켜고 끌 때 부른다.
 */
export function board(id, head, { options, settings, eyes = ['ex', 'ko'], onloop } = {}) {
  const count = h('span', { class: 's-count', role: 'status' });
  const fill = h('i');
  const loop = onloop && h('button', { type: 'button', class: 'loop', onclick: () => { setPref('loop', !prefs.loop); drawLoop(1); pop(loop.firstChild); onloop(); } });
  const drawLoop = (round) => {
    loop.setAttribute('aria-pressed', String(prefs.loop));
    loop.replaceChildren(icon('loop'), prefs.loop && round > 1 ? `${round}바퀴째` : '계속 반복');
  };
  if (loop) drawLoop(1);
  const progress = h('div', { class: 's-progress' }, h('div', { class: 'track', 'aria-hidden': 'true' }, fill), count, loop);
  const bar = h('div', { class: 's-bar' });
  const ask = h('div', { class: 's-q' });
  const star = h('span', { class: 's-star' });
  const main = h('div', { class: 's-main' });
  const act = h('div', { class: 's-act' });
  const eyeButtons = eyes.map((key) => eyeToggle(key, EYES[key][0], () => applyPrefs()));
  // 마우스로 연 창을 닫으면 설정 단추에서 초점을 뺀다. 남아 있으면 스페이스를 누를 때 창이 또 열린다.
  const openSettings = (e) => popover('학습 설정', [h('h2', null, '학습 설정'),
    settings?.(), eyes.map((key) => toggleRow(`${EYES[key][0]} 보기`, key, sync)), sizeRows(), voiceSelect()], () => e.detail && document.activeElement?.closest('button')?.blur());
  const sync = () => { applyPrefs(); eyeButtons.forEach((x) => x.sync()); };
  const opts = h('div', { class: 's-opts' }, options, h('div', { class: 'eyes pc-only' }, eyeButtons));
  const tools = h('div', { class: 's-tools' }, star, h('button', { class: 'icon-btn', type: 'button', 'aria-label': '학습 설정', onclick: openSettings }, icon('gear')));
  const body = h('div', { class: 's-body' }, ask, main);
  const el = h('main', { class: 'study' },
    h('header', { class: 's-top' }, h('a', { class: 'icon-btn', href: `#/d/${id}`, 'aria-label': '뒤로' }, icon('back')), head),
    bar, opts, tools, progress, body, act);
  const applyPrefs = () => {
    for (const [key, [, hide]] of Object.entries(EYES)) el.classList.toggle(hide, !prefs[key]);
    // 예문 학습에는 해석 단추가 따로 있고, 테스트에서는 '예문 해석' 단추 하나가 빈칸 문제의 해석까지 맡는다.
    if (!eyes.includes('exKo')) el.classList.toggle(EYES.exKo[1], !prefs.ko);
  };
  applyPrefs();
  // 마우스로 누른 버튼에 초점이 남아 있으면 스페이스와 엔터가 그 버튼을 또 누른다.
  el.addEventListener('click', (e) => { if (e.detail) document.activeElement?.closest('button')?.blur(); });

  let timer = 0;
  const b = {
    el, bar, ask, main, act,
    /** 지금 문제가 받는 키. 문제를 새로 그리면 비워진다. */
    keys: null,
    /**
     * 한 문제를 그린다. mode는 화면 종류를 나타내는 클래스, word는 북마크할 수 있는 지금 단어.
     * move: 1은 다음 문제, -1은 앞 문제로 넘기고, 0은 같은 문제에서 답만 펼친다. away는 앞 문제가 나가는 쪽
     */
    show({ mode, question, word, answer = [], actions = [], keys = null, move = 1, away = move * -90 }) {
      clearTimeout(timer);
      b.keys = keys;
      if (move) { sendAway(body, away); scrollTo(0, 0); }   // 긴 문제를 내려 보던 중이면 새 문제는 맨 위부터
      el.className = `study ${mode}`;
      applyPrefs();
      opts.hidden = tools.hidden = mode === 'finish' || mode === 'setup';
      ask.replaceChildren(...[question].flat(2).filter(Boolean));
      star.replaceChildren(word ? starButton(store.wordProgress(id, word.id).star, (on) => store.setStar(id, word.id, on)) : '');
      main.replaceChildren(...[answer].flat().filter(Boolean));
      act.replaceChildren(...actions.filter(Boolean));
      if (move) {
        slide(ask, move * 90, { ms: 460, delay: 50 });
        const items = main.querySelectorAll('.choice, .sense, .result-list li, .set-row, #write');
        rise(items, { delay: 130, step: mode === 'finish' ? 26 : 45 });
      } else rise(main.querySelectorAll('.sense'), { y: 14, step: 60 });
    },
    /** 답한 다음의 '다음' 단추. more를 주면(맞혔을 때) 설정에 따라 그만큼 더 있다가 저절로 넘어간다. 바로 넘기는 함수를 돌려준다. */
    next(run, more = null) {
      let gone = false;
      const once = () => { if (gone) return; gone = true; clearTimeout(timer); run(); };
      const btn = button('다음', once, 'primary', 'Enter');
      act.replaceChildren(btn);
      rise([btn], { y: 10 });
      b.keys = onKey(['Enter'], once);
      if (more === null) btn.focus();
      else if (prefs.auto) timer = setTimeout(once, { fast: 350, normal: 750, slow: 1900 }[prefs.speed] + more);
      return once;
    },
    progress(done, total, text = `${done}/${total}`, round = 1) {
      progress.hidden = !total;
      fill.style.width = `${total ? (done / total) * 100 : 0}%`;
      count.textContent = text;
      if (loop) drawLoop(round);
    },
    /** 한 바퀴를 다 돌아 다시 시작할 때 반복 그림을 한 번 돌린다. */
    spin() { play(loop?.firstChild, [{ transform: 'none' }, { transform: 'rotate(360deg)' }], { ms: 700 }); },
  };
  setKeys((e) => { if (!typing(e)) b.keys?.(e); });
  return b;
}
/** 맞히면 저절로 넘어갈지, 얼마나 빨리 넘어갈지 고르는 줄 */
export function autoRows() {
  const speeds = h('div', { class: 'field', hidden: !prefs.auto }, h('span', null, '넘어가는 빠르기'),
    segment('넘어가는 빠르기', prefs.speed, [['fast', '빠르게'], ['normal', '보통'], ['slow', '천천히']], (v) => setPref('speed', v)));
  return [toggleRow('맞히면 자동으로 넘어가기', 'auto', () => { speeds.hidden = !prefs.auto; }), speeds];
}
/** 뜻이 여러 개인 단어를 어디까지 알아야 맞는지 고르는 줄 */
export const knowRow = (apply) => h('div', { class: 'field' }, h('span', null, '뜻이 여러 개면'),
  segment('뜻이 여러 개면', prefs.know, [['all', '모두 맞히기'], ['each', '번호마다'], ['one', '하나만']], (v) => { setPref('know', v); apply(); }));

// ── 문제에 쓰는 조각 ──

/** 다 끝냈을 때 그려지는 체크 */
export function doneMark() {
  const mark = icon('check');
  mark.firstChild.setAttribute('pathLength', '1');
  return h('div', { class: 'done-mark', 'aria-hidden': 'true' }, mark);
}
export const posOf = (w) => w.senses[0]?.pos;
export const pron = (w) => soundButton(w.word, posOf(w));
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
export const bigWord = (w) => {
  const lines = balance(w.word, innerWidth < 700 ? 14 : 20);
  return h('p', { class: 's-word', style: `--len:${Math.max(longest(lines), Math.min(w.word.length, 10), 5)}` },
    h('button', { type: 'button', class: 'say', onclick: () => speak(w.word, posOf(w)) }, lines.length > 1 ? lines.flatMap((t) => [h('span', null, t), ' ']) : w.word), pron(w));
};
/** 표제어가 들어 있는 첫 예문. make로 표제어 자리를 바꿔 그린다. */
export function exampleOf(w, make) {
  const [ex] = usedIn(w);
  return ex && h('p', { class: 'example' }, h('span', { class: 'en' }, markHeadword(ex.en, w.word, make)), ex.ko && h('small', { class: 'ex-ko' }, h('span', null, ex.ko)));
}
export const blank = () => h('span', { class: 'blank' });
export const inBold = (t) => h('b', null, t);
export const meaning = (s, numbered) => h('p', { class: 'meaning' }, numbered && h('i', { class: 'sense-no' }, s.n), posMark(s.pos), h('span', { class: 'ko' }, unbroken(s.ko)));
export const meanings = (w) => w.senses.map((s, _, all) => meaning(s, all.length > 1));
/** 뜻을 보고 영어를 떠올리는 문제. 뜻이 여러 줄이어도 읽기 좋게 왼쪽으로 맞춘다. */
export const byMeaning = (w, hint = true) => h('div', { class: 'prompt' }, meanings(w), hint && exampleOf(w, blank));
/** 예문 문제. make로 표제어 자리를 바꿔 그린다. */
export const sentence = (w, ex, make, ko = ex.ko && h('small', { class: 'gap-ko' }, h('span', null, ex.ko))) =>
  h('div', { class: 'gapped' }, h('p', null, markHeadword(ex.en, w.word, make)), ko);

/** 뜻마다 유의어와 반의어를 크게 보여 준다. 단어를 누르면 발음이 나온다. */
export function relatedList(w) {
  const { senses, loose } = bySense(w);
  const line = (g, side, name) => g[side].length > 0 && h('p', { class: `rel ${side}` }, h('i', null, name),
    h('span', null, g[side].map((r) => h('span', null, h('button', { type: 'button', class: 'say', onclick: (e) => { e.stopPropagation(); speak(r.w, g.pos); } }, r.w), r.note && h('small', null, r.note)))));
  const block = (g, head) => (g.syn.length > 0 || g.ant.length > 0) && h('div', { class: 'sense' }, head, line(g, 'syn', '유의어'), line(g, 'ant', '반의어'));
  const known = senses.map((s) => block(s, meaning(s, senses.length > 1))).filter(Boolean);
  // 뜻 번호가 없는 유의어만 있으면 뜻을 모두 보여 주고 그 아래에 모은다.
  return h('div', { class: 'rels' }, known, block({ ...loose, pos: posOf(w) }, !known.length && meanings(w)));
}

export const wordList = (rows) => h('div', { class: 'result-list' }, h('ol', null, rows.map(({ w, text = briefMeaning(w), note, bad, below }) => h('li', { class: `${bad ? 'bad' : ''} ${below ? 'below' : ''}` },
  h('b', null, w.word), h('span', null, text), note && h('small', null, note)))));

// ── 나올 단어 ──

/** 전체, 북마크, 틀린 단어 가운데 볼 것을 고르는 단추. 고를 것이 없으면 그리지 않는다. */
export const FROM = { all: ['전체', () => true], star: ['북마크', (p) => p.star], wrong: ['틀린 단어', isWrong] };
export const pickFrom = (d, words, from) => words.filter((w) => FROM[from][1](store.wordProgress(d.id, w.id)));
export function fromBar(d, words, from, onpick) {
  const kinds = Object.keys(FROM).map((k) => [k, pickFrom(d, words, k).length]).filter(([k, n]) => n || k === 'all');
  return !d.isSet && kinds.length > 1 && segment('나올 단어', from, kinds.map(([k, n]) => [k, [FROM[k][0], h('small', null, n)]]), onpick);
}
/** 오답 보기를 고를 단어들. 모아 보기나 단어가 몇 개 없는 단어장은 다른 단어장의 단어도 쓴다. */
export const rivals = (d) => (d.isSet || d.words.length < 8 ? [...d.words, ...store.decks().flatMap((x) => x.words)] : d.words);
export const nothing = (id, text = '이 범위에 단어가 없어요') => ({ mode: 'finish', question: h('h2', { class: 's-title' }, text), actions: [button('돌아가기', () => go(`/d/${id}`), 'primary')] });
