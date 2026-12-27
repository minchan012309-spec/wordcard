// 플래시카드, 3단계 반복 학습, 테스트
//
// 위에서부터 진행 줄, 문제, 답, 화면 아래에 떠 있는 단추 순서다.
import { chime } from '../audio.js';
import { h, icon, posMark, unbroken, go, soundButton, starButton, speak, senseList, markHeadword, setKeys, refresh, segment, prefs, setPref, eyeToggle, toggleRow, popover, voiceSelect, sizeRows, prepareSpeech } from '../ui.js';
import { rise, slide, shake, pop, sendAway, countUp, thumb } from '../motion.js';
import * as store from '../store.js';
import { shuffle, makeChoices, checkSpelling, gradeMeaning, meaningParts, makeParts, pickQuestions, LoopQueue } from '../quiz.js';
import { briefMeaning, bySense } from '../word.js';
import { headwordPattern } from '../importer.js';
import { scopedWords, scopeOf, sections, sectionSize } from '../scope.js';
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

/**
 * 공부 화면의 틀.
 * @param head 맨 위, 뒤로 가기 옆에 놓을 것 (제목이나 단계 탭)
 * @param options 보기 설정
 * @param settings 오른쪽 위 설정 단추를 누르면 나오는 줄들
 */
function board(id, head, options, settings) {
  const count = h('span', { class: 's-count', role: 'status' });
  const fill = h('i');
  const progress = h('div', { class: 's-progress' }, h('div', { class: 'track', 'aria-hidden': 'true' }, fill), count);
  const bar = h('div', { class: 's-bar' });
  const ask = h('div', { class: 's-q' });
  const tools = h('div', { class: 's-tools' });
  const main = h('div', { class: 's-main' });
  const act = h('div', { class: 's-act' });
  const eyes = [eyeToggle('ex', '예문', () => applyPrefs()), eyeToggle('ko', '예문 해석', () => applyPrefs())];
  // 마우스로 연 창을 닫으면 설정 단추에서 초점을 뺀다. 남아 있으면 스페이스를 누를 때 창이 또 열린다.
  const openSettings = (e) => popover('학습 설정', [h('h2', null, '학습 설정'),
    settings?.(), toggleRow('예문 보기', 'ex', sync), toggleRow('예문 해석 보기', 'ko', sync), sizeRows(), voiceSelect()], () => e.detail && document.activeElement?.closest('button')?.blur());
  const sync = () => { applyPrefs(); eyes.forEach((x) => x.sync()); };
  const opts = h('div', { class: 's-opts' }, options, eyes,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '학습 설정', onclick: openSettings }, icon('gear')));
  const body = h('div', { class: 's-body' }, ask, main);
  const el = h('main', { class: 'study' },
    h('header', { class: 's-top' }, h('a', { class: 'icon-btn', href: `#/d/${id}`, 'aria-label': '뒤로' }, icon('back')), head, tools),
    bar, progress, opts, body, act);
  const applyPrefs = () => { el.classList.toggle('no-ex', !prefs.ex); el.classList.toggle('no-ko', !prefs.ko); };
  applyPrefs();
  // 마우스로 누른 버튼에 초점이 남아 있으면 스페이스와 엔터가 그 버튼을 또 누른다.
  el.addEventListener('click', (e) => { if (e.detail) document.activeElement?.closest('button')?.blur(); });
  return {
    el, bar, main, act, applyPrefs,
    /**
     * 한 문제를 그린다. mode는 화면 종류를 나타내는 클래스.
     * move: 1은 다음 문제, -1은 앞 문제로 넘기고, 0은 같은 문제에서 답만 펼친다.
     */
    show({ mode, question, tool = [], answer = [], actions = [], move = 1 }) {
      if (move) sendAway(body, move * -90);
      el.className = `study ${mode}`;
      applyPrefs();
      opts.hidden = mode === 'finish' || mode === 'setup';
      ask.replaceChildren(...[question].flat());
      tools.replaceChildren(...tool.filter(Boolean));
      main.replaceChildren(...[answer].flat().filter(Boolean));
      act.replaceChildren(...actions.filter(Boolean));
      if (move) {
        slide(ask, move * 90, { ms: 460, delay: 50 });
        const items = main.querySelectorAll('.choice, .sense, .result-list > li, .choose, #write');
        rise(items, { delay: 130, step: mode === 'finish' ? 26 : 45 });
      } else rise(main.querySelectorAll('.sense'), { y: 14, step: 60 });
    },
    actions(...list) { act.replaceChildren(...list); rise(list, { y: 10 }); },
    tools(...list) { tools.replaceChildren(...list.filter(Boolean)); rise(tools.children, { y: 6 }); },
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
const bigWord = (text) => {
  const longest = Math.max(...text.split(/\s+/).map((t) => t.length));
  return h('p', { class: 's-word', style: `--len:${Math.max(longest, Math.min(text.length, 10), 5)}` }, text);
};
const wordTools = (id, w) => [soundButton(w.word, w.senses[0]?.pos), starButton(store.wordProgress(id, w.id).star, (on) => store.setStar(id, w.id, on))];
/** 표제어가 들어 있는 첫 예문. make로 그 자리를 바꿔 그린다. */
function exampleOf(w, make) {
  const re = headwordPattern(w.word);
  const ex = re && w.ex.find((e) => re.test(e.en));
  return ex && h('p', { class: 'example' }, h('span', { class: 'en' }, markHeadword(ex.en, w.word, make)), ex.ko && h('small', { class: 'ex-ko' }, h('span', null, ex.ko)));
}
const meanings = (w) => bySense(w).senses.map((s, _, all) => h('p', { class: 'meaning' }, all.length > 1 && h('i', { class: 'sense-no' }, s.n), posMark(s.pos), h('span', { class: 'ko' }, unbroken(s.ko))));
/** 뜻을 보고 영어를 쓰는 문제. 뜻이 여러 줄이어도 읽기 좋게 왼쪽으로 맞춘다. */
const byMeaning = (w) => h('div', { class: 'prompt' }, meanings(w), exampleOf(w, () => h('span', { class: 'blank' })));
const wordList = (rows) => h('ol', { class: 'result-list' }, rows.map(({ w, note, bad, below }) => h('li', { class: `${bad ? 'bad' : ''} ${below ? 'below' : ''}` },
  h('b', null, w.word), h('span', null, briefMeaning(w)), note && h('small', null, note))));

/** 가려 둔 뜻. 누르면 모두 보인다. */
function hiddenSenses(w, open) {
  return h('div', { class: 'covered', onclick: open }, h('div', { 'aria-hidden': 'true' }, senseList(w)));
}

// ── 플래시카드 ─────────────────────────────────────────────

export function cardsView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  let words = scopedWords(d);
  let i = 0, open = false, unknown = [];
  prepareSpeech(words);
  const b = board(id, h('h1', null, '플래시카드'), button('섞기', () => restart(shuffle(words)), 'small'));

  const move = (step) => { const to = Math.min(Math.max(i + step, 0), words.length); if (to === i) return; i = to; open = false; draw(step); };
  const flip = () => { open = !open; draw(0); };
  const sort = (known) => { if (!known) unknown.push(words[i]); move(1); };
  const restart = (list) => { words = list; i = 0; open = false; unknown = []; draw(); };

  function draw(step = 1) {
    const total = words.length;
    b.progress(Math.min(i, total), total, i < total ? `${i + 1} / ${total}` : '');
    if (i >= total) {
      b.show({
        mode: 'finish',
        question: total ? [doneMark(), h('h2', { class: 's-title' }, '끝까지 봤어요'), h('p', { class: 's-sub' }, unknown.length ? `${total}단어 중 ${unknown.length}단어가 아직 헷갈려요.` : `${total}단어를 모두 알고 있어요.`)]
          : h('h2', { class: 's-title' }, '이 범위에 단어가 없어요'),
        answer: wordList(words.map((w) => ({ w, bad: unknown.includes(w), note: unknown.includes(w) && '모름' }))),
        actions: [button('처음부터', () => restart(scopedWords(d))), unknown.length > 0 && button(`모르는 ${unknown.length}단어만 다시`, () => restart(unknown), 'primary')],
      });
      return;
    }
    const w = words[i];
    b.show({
      mode: 'cards', move: step, question: bigWord(w.word), tool: wordTools(id, w),
      answer: open ? senseList(w) : hiddenSenses(w, flip),
      actions: open ? [button('몰라요', () => sort(false), 'no', 'Space'), button('알아요', () => sort(true), 'primary', 'Enter')] : [button('뜻 보기', flip, 'primary', 'Space')],
    });
  }
  setKeys((e) => {
    if (i >= words.length || typing(e)) return;
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (open) answerKey(e, () => sort(false), () => sort(true));
    else if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !onButton(e)) { e.preventDefault(); flip(); }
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
    clue.replaceChildren(h('b', null, w.word.slice(0, used)), '(으)로 시작해요');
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

/** 구간 줄: 구간마다 이 단계를 끝냈는지 보여주고, 한 구간의 단어 수를 바꾼다. */
function sectionBar(id, no, list, now, passed) {
  const nav = h('nav', { class: 'sections', 'aria-label': '학습 구간' },
    now === 'w' && h('a', { class: 'section', href: `#/d/${id}/learn/${no}/w`, 'aria-current': 'true' }, '틀린 단어'),
    list.map((s, i) => {
      const done = s.words.every(passed);
      return h('a', { class: `section ${done ? 'done' : ''}`, href: `#/d/${id}/learn/${no}/${i + 1}`, 'aria-current': i === now ? 'true' : null, 'aria-label': `${s.from}번부터 ${s.to}번${done ? ', 완료' : ''}` }, `${s.from}~${s.to}`, done && icon('check'));
    }));
  thumb(nav, '구간', '[aria-current]');
  return [nav, sizeSelect(() => { const path = `/d/${id}/learn/${no}`; location.hash.slice(1) === path ? refresh() : go(path); })];
}

export function learnView(id, stageNo, sectionNo) {
  const d = store.deck(id);
  if (!d) return missing();
  const no = Number(stageNo);
  const key = `s${no}`;
  const passed = (w) => store.wordProgress(id, w.id)[key];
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
  let keys = null;
  let timer = 0;

  const tabs = h('nav', { class: 's-tabs', 'aria-label': '학습 단계' }, STAGE_NAMES.map((name, i) => h('a', { href: `#/d/${id}/learn/${i + 1}/${here}`, 'aria-current': i + 1 === no ? 'page' : null }, name)));
  thumb(tabs, '학습 단계', '[aria-current]');
  const speeds = h('div', { class: 'field', hidden: !prefs.auto }, h('span', null, '넘어가는 빠르기'),
    segment('넘어가는 빠르기', prefs.speed, [['fast', '빠르게'], ['normal', '보통'], ['slow', '천천히']], (v) => setPref('speed', v)));
  const b = board(id, tabs,
    no === 3 && segment('쓸 것', prefs.write, [['en', '영어 쓰기'], ['ko', '뜻 쓰기']], (v) => { setPref('write', v); draw(); }),
    () => [no > 1 && toggleRow('맞히면 자동으로 넘어가기', 'auto', () => { speeds.hidden = !prefs.auto; }), no > 1 && speeds,
      no === 2 && toggleRow('뜻 여러 개 고르기', 'multi', draw),
      no === 3 && h('div', { class: 'field' }, h('span', null, '뜻 쓰기 정답'),
        segment('뜻 쓰기 정답', prefs.need, [['one', '하나만'], ['each', '번호마다'], ['all', '모두']], (v) => { setPref('need', v); if (prefs.write === 'ko') draw(); })),
      no > 1 && toggleRow('발음 자동으로 듣기', 'sound', () => {}),
      no < 3 && toggleRow('맞고 틀릴 때 효과음', 'fx', () => {})]);

  const pass = () => { store.recordStudy(id, queue.current.id, { [key]: true }); queue.pass(); draw(); };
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
  const wrong = () => { const w = queue.current; misses.set(w.id, (misses.get(w.id) || 0) + 1); store.addWrong(id, w.id); };

  function draw() {
    clearTimeout(timer);
    keys = null;
    b.progress(before + queue.done, scope.length);
    b.bar.replaceChildren(...sectionBar(id, no, list, now, passed));
    const w = queue.current;
    prepareSpeech([...queue.queue, ...scopedWords(d)]);   // 지금 단어와 다음 단어의 소리부터 만든다
    if (w) [memorize, recall, prefs.write === 'ko' ? writeMeaning : spell][no - 1](w); else finish();
  }

  function finish() {
    const next = now === 'w' ? null : list[now + 1];
    const again = () => { store.resetStages(id, scope.map((x) => x.id)); const path = `/d/${id}/learn/1/${here}`; location.hash.slice(1) === path ? refresh() : go(path); };
    const label = now === 'w' ? '틀린 단어' : `${list[now].from}~${list[now].to}번`;
    const nextSection = next && button(`다음 구간 ${next.from}~${next.to}번`, () => go(`/d/${id}/learn/${no === 3 ? 1 : no}/${now + 2}`), no === 3 ? 'primary' : '');
    b.show({
      mode: 'finish',
      question: [doneMark(), h('h2', { class: 's-title' }, `${label} ${STAGE_NAMES[no - 1]} 완료`),
        h('p', { class: 's-sub' }, misses.size ? `${scope.length}단어 통과, ${misses.size}단어는 한 번 이상 틀렸어요.` : `${scope.length}단어를 모두 통과했어요.`)],
      answer: wordList([...scope].sort((x, y) => (misses.get(y.id) || 0) - (misses.get(x.id) || 0)).map((w) => ({ w, bad: misses.has(w.id), note: misses.has(w.id) && `${misses.get(w.id)}번 틀림` }))),
      actions: [button('이 구간 처음부터', again), nextSection,
        no < 3 ? button(`이 구간 ${STAGE_NAMES[no]}`, () => go(`/d/${id}/learn/${no + 1}/${here}`), 'primary')
          : !next && button('테스트', () => go(`/d/${id}/test`), 'primary')],
    });
  }

  function memorize(w) {
    const base = { question: bigWord(w.word), tool: wordTools(id, w) };
    const no_ = () => { ring('wrong'); wrong(); fail(); };
    const yes = () => { ring('right'); pass(); };
    const open = () => {
      b.show({ ...base, mode: 'question', move: 0, answer: senseList(w), actions: [button('모르겠어요', no_, 'no', 'Space'), button('알아요', yes, 'primary', 'Enter')] });
      keys = (e) => answerKey(e, no_, yes);
    };
    b.show({ ...base, mode: 'question', answer: hiddenSenses(w, open), actions: [button('뜻 확인', open, 'primary', 'Space')] });
    keys = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !onButton(e)) { e.preventDefault(); open(); } };
  }

  // '다음'을 누르려는 순간에 화면이 저절로 넘어가면 새 문제의 보기가 눌린다. 막 넘어온 직후의 손가락은 받지 않는다.
  const pickable = (i, onclick, text) => { const born = performance.now(); return h('button', { type: 'button', class: 'choice', onclick: (e) => { if (!e.detail || performance.now() - born > 260) onclick(); } }, h('kbd', null, i + 1), h('span', null, text)); };
  const picking = (w, buttons, note) => ({
    question: [bigWord(w.word), exampleOf(w, (t) => h('b', null, t))].filter(Boolean), tool: wordTools(id, w),
    answer: [note && h('p', { class: 'hint center' }, note), h('div', { class: 'choices' }, buttons)],
  });
  /** 보기마다 결과를 적는다. 맞혔으면 넘어가고, 틀렸으면 뜻과 예문을 모두 펼친다. */
  function settle(w, buttons, marks) {
    const ok = !marks.some((m) => m === 'wrong' || m === 'missing');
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
    b.show({ mode: 'question missed', move: 0, question: [bigWord(w.word), senseList(w)], tool: wordTools(id, w), answer: h('div', { class: 'choices' }, buttons), actions: [button('다음', fail, 'primary', 'Enter')] });
    keys = (e) => { if (e.key === 'Enter' && !e.repeat && !onButton(e)) fail(); };
    rise(b.el.querySelectorAll('.s-q .sense'), { y: 14 });
    buttons.forEach((x, i) => marks[i] === 'wrong' && shake(x));
    b.act.lastChild.focus();
  }

  function recall(w) {
    say(w);
    if (prefs.multi) { recallMany(w); return; }
    const choices = makeChoices(w, d.words);
    const choose = (i) => {
      if (!choices[i] || buttons[i].disabled) return;
      settle(w, buttons, choices.map((c, j) => (c === w ? (i === j ? 'right' : 'answer') : i === j ? 'wrong' : '')));
    };
    const buttons = choices.map((c, i) => pickable(i, () => choose(i), briefMeaning(c)));
    b.show({ mode: 'question', ...picking(w, buttons) });
    keys = (e) => { if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1); };
  }

  /** 뜻을 하나씩 쪼갠 보기에서 맞는 뜻을 모두 고른다. */
  function recallMany(w) {
    const parts = makeParts(w, d.words);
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
  function writing({ question, tool, box, extra, onsubmit, giveUp }) {
    const form = h('form', { id: 'write', onsubmit: (e) => { e.preventDefault(); onsubmit(); } }, extra, box.el);
    b.show({ mode: 'question', question, tool, answer: form, actions: [button('모르겠어요', giveUp, 'no'), h('button', { class: 'btn primary', form: 'write' }, '확인', h('kbd', null, 'Enter'))] });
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
      if (!missed) { missed = true; wrong(); say(w); b.tools(...wordTools(id, w)); }
      if (mine) shake(box.input);
      form.classList.add('missed');
      feedback.replaceChildren(...[mine ? h('p', { class: 'nope' }, '정답이 아니에요 ', h('s', null, mine)) : h('p', { class: 'mine' }, '정답'), h('p', { class: 'answer' }, w.word), h('p', { class: 'hint' }, '한 번 따라 쓰면 다음으로 넘어가요.')]);
      box.trace();
    };
    const form = writing({
      question: byMeaning(w),
      tool: [], box, extra: feedback, giveUp: reveal,
      onsubmit: () => {
        if (!box.input.value.trim()) { box.input.focus(); return; }
        const ok = checkSpelling(w.word, box.value());
        if (ok && missed) { fail(); return; }
        if (!ok) { reveal(); return; }
        box.input.disabled = true;
        form.classList.add('right');
        pop(box.input);
        say(w);
        b.tools(...wordTools(id, w));
        if (!box.hinted()) { passSoon(); return; }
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
    const base = { question: [bigWord(w.word), exampleOf(w, (t) => h('b', null, t))].filter(Boolean), tool: wordTools(id, w) };
    const reveal = ({ hit, wrong: bad, left }) => {
      wrong();
      const says = hit.length
        ? [h('p', { class: 'nope' }, '뜻을 덜 썼어요'), h('p', { class: 'mine' }, '빠진 뜻 ', h('b', null, left.join(', ')))]
        : bad.length > 0 && [h('p', { class: 'nope' }, '정답이 아니에요 ', h('s', null, bad.join(', ')))];
      b.show({ ...base, question: bigWord(w.word), mode: 'question missed-ko', move: 0, answer: h('div', { class: 'mine-box' }, says, senseList(w)), actions: [button('다음', fail, 'primary', 'Enter')] });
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
const testOptions = { type: 'choice', count: 20, order: 'random' };
try { Object.assign(testOptions, JSON.parse(localStorage.getItem(TEST_KEY))); } catch { /* 처음이면 기본값 */ }
const setTest = (key, value) => { testOptions[key] = value; localStorage.setItem(TEST_KEY, JSON.stringify(testOptions)); };

export function testView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const pool = scopedWords(d).filter((w) => w.senses.length);
  const isStarred = (w) => store.wordProgress(id, w.id).star;
  let count = 0;
  let keys = null;
  const b = board(id, h('h1', null, '테스트'));

  function setup() {
    keys = null;
    const history = store.tests(id).slice(0, 5);
    const counts = [10, 20, 30].filter((n) => n < pool.length);
    // 저장해 둔 문항 수보다 단어가 적으면 전체를 낸다.
    count = counts.includes(testOptions.count) ? testOptions.count : 0;
    const starred = pool.filter(isStarred).length;
    const title = h('h2', { class: 's-title' });
    const size = () => { title.textContent = `${count || pool.length}문제를 풀어볼까요?`; };
    size();
    b.progress(0, 0);
    const row = (title, el, hint) => h('div', { class: 'choose' }, h('h2', null, title), el, hint && h('p', { class: 'hint' }, hint));
    b.show({
      mode: 'setup',
      question: [title, h('p', { class: 's-sub' }, [d.name, scopeOf(d)].filter(Boolean).join(', '))],
      answer: [h('div', { class: 'chooses' },
        row('문제 유형', segment('문제 유형', testOptions.type, [['choice', '뜻 고르기'], ['spell', '단어 쓰기'], ['mix', '섞어서']], (v) => setTest('type', v))),
        row('문항 수', segment('문항 수', count, [...counts.map((n) => [n, `${n}문제`]), [0, `전체 ${pool.length}`]], (v) => { count = v; setTest('count', v); size(); })),
        row('출제 순서', segment('출제 순서', testOptions.order, [['random', '랜덤'], ['order', '단어장 순서'], ['star', '북마크 우선']], (v) => setTest('order', v)),
          starred ? `북마크한 단어가 ${starred}개 있어요.` : '아직 북마크한 단어가 없어요.')),
        history.length > 0 && h('section', { class: 'history' }, h('h2', null, '지난 점수'), h('ul', { class: 'history' }, history.map((t) => h('li', null, h('b', null, `${t.right} / ${t.total}`),
          h('span', null, `${t.group || '전체'}, ${new Date(t.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}`)))))],
      actions: [button('테스트 시작', run, 'primary')],
    });
  }

  function run() {
    const words = pickQuestions(pool, testOptions.order, count, isStarred);
    const wrong = [];
    let i = 0;
    const next = (ok, given) => {
      if (!ok) { wrong.push({ w: words[i], given }); store.addWrong(id, words[i].id); }
      i++;
      i < words.length ? ask() : result();
    };
    const ask = () => {
      const w = words[i];
      b.progress(i, words.length, `${i + 1} / ${words.length}`);
      if (testOptions.type === 'choice' || (testOptions.type === 'mix' && i % 2 === 0)) {
        const choices = makeChoices(w, d.words);
        const choose = (c) => next(c === w, briefMeaning(c));
        b.show({
          mode: 'question', question: [bigWord(w.word), exampleOf(w, (t) => h('b', null, t))].filter(Boolean),
          answer: h('div', { class: 'choices' }, choices.map((c, n) => h('button', { type: 'button', class: 'choice', onclick: () => choose(c) }, h('kbd', null, n + 1), h('span', null, briefMeaning(c))))),
        });
        keys = (e) => { const c = /^[1-4]$/.test(e.key) && choices[e.key - 1]; if (c) choose(c); };
      } else {
        keys = null;
        const box = englishBox(w);
        b.show({
          mode: 'question', question: byMeaning(w),
          answer: h('form', { id: 'write', onsubmit: (e) => { e.preventDefault(); next(checkSpelling(w.word, box.value()), box.value()); } }, box.el),
          actions: [h('button', { class: 'btn primary', form: 'write' }, '다음', h('kbd', null, 'Enter'))],
        });
        box.input.focus();
      }
    };
    const result = () => {
      keys = null;
      const right = words.length - wrong.length;
      store.addTest(id, { type: testOptions.type, group: scopeOf(d), total: words.length, right });
      b.progress(0, 0);
      const score = h('b', null, right);
      b.show({
        mode: 'finish',
        question: [!wrong.length && doneMark(), h('p', { class: 's-sub' }, '테스트 결과'), h('p', { class: 's-score' }, score, ` / ${words.length}`), h('p', { class: 's-sub' }, wrong.length ? `${wrong.length}단어를 틀렸어요.` : '모두 맞혔어요.')].filter(Boolean),
        answer: wordList((wrong.length ? wrong : words.map((w) => ({ w }))).map(({ w, given }) => ({ w, bad: wrong.length > 0, below: true, note: wrong.length > 0 && (given ? `내 답: ${given}` : '답을 쓰지 않음') }))),
        actions: [button('다시 테스트', setup), wrong.length > 0 && button('틀린 단어 학습', () => {
          wrongOnly = { id, ids: wrong.map((x) => x.w.id) };
          store.resetStages(id, wrongOnly.ids);
          go(`/d/${id}/learn/1/w`);
        }, 'primary')],
      });
      countUp(score, right);
    };
    ask();
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  if (pool.length) setup();
  else b.show({ mode: 'finish', question: h('h2', { class: 's-title' }, '문제를 낼 단어가 없어요'), actions: [button('돌아가기', () => go(`/d/${id}`), 'primary')] });
  return b.el;
}
