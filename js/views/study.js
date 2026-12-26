// 플래시카드, 3단계 반복 학습, 간단 테스트
//
// 위에서부터 진행 줄, 문제, 답, 화면 아래에 떠 있는 단추 순서다.
import { h, icon, posMark, go, soundButton, starButton, speak, senseList, markHeadword, setKeys, refresh, segment, prefs, setPref, eyeToggle } from '../ui.js';
import * as store from '../store.js';
import { shuffle, makeChoices, checkSpelling, checkMeaning, pickQuestions, LoopQueue } from '../quiz.js';
import { briefMeaning, bySense } from '../word.js';
import { headwordPattern } from '../importer.js';
import { scopedWords, scopeOf, sections, sectionSize, setSectionSize } from '../scope.js';
import { missing } from './deck.js';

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
 */
function board(id, head, options) {
  const count = h('span', { class: 's-count', role: 'status' });
  const fill = h('i');
  const progress = h('div', { class: 's-progress' }, h('div', { class: 'track', 'aria-hidden': 'true' }, fill), count);
  const bar = h('div', { class: 's-bar' });
  const ask = h('div', { class: 's-q' });
  const tools = h('div', { class: 's-tools' });
  const main = h('div', { class: 's-main' });
  const act = h('div', { class: 's-act' });
  const opts = h('div', { class: 's-opts' }, options);
  const el = h('main', { class: 'study' },
    h('header', { class: 's-top' }, h('a', { class: 'icon-btn', href: `#/d/${id}`, 'aria-label': '뒤로' }, icon('back')), head, tools),
    bar, progress, opts, h('div', { class: 's-body' }, ask, main), act);
  const applyPrefs = () => { el.classList.toggle('no-ex', !prefs.ex); el.classList.toggle('no-ko', !prefs.ko); };
  applyPrefs();
  // 마우스로 누른 버튼에 초점이 남아 있으면 스페이스와 엔터가 그 버튼을 또 누른다.
  el.addEventListener('click', (e) => { if (e.detail) document.activeElement?.closest('button')?.blur(); });
  return {
    el, bar, main, act, applyPrefs,
    /** 한 문제를 그린다. mode는 화면 종류를 나타내는 클래스 */
    show({ mode, question, tool = [], answer = [], actions = [] }) {
      el.className = `study ${mode}`;
      applyPrefs();
      opts.hidden = mode === 'finish' || mode === 'setup';
      ask.replaceChildren(...[question].flat());
      tools.replaceChildren(...tool.filter(Boolean));
      main.replaceChildren(...[answer].flat().filter(Boolean));
      act.replaceChildren(...actions.filter(Boolean));
    },
    progress(done, total, text = `${done}/${total}`) {
      progress.hidden = !total;
      fill.style.width = `${total ? (done / total) * 100 : 0}%`;
      count.textContent = text;
    },
  };
}

const viewToggles = (apply) => [eyeToggle('ex', '예문', apply), eyeToggle('ko', '예문 해석', apply)];
const bigWord = (text) => {
  const longest = Math.max(...text.split(/\s+/).map((t) => t.length));
  return h('p', { class: 's-word', style: `--len:${Math.max(longest, Math.min(text.length, 10), 5)}` }, text);
};
const wordTools = (id, w) => [soundButton(w.word), starButton(store.wordProgress(id, w.id).star, (on) => store.setStar(id, w.id, on))];
/** 표제어가 들어 있는 첫 예문. make로 그 자리를 바꿔 그린다. */
function exampleOf(w, make) {
  const re = headwordPattern(w.word);
  const ex = re && w.ex.find((e) => re.test(e.en));
  return ex && h('p', { class: 'example' }, h('span', { class: 'en' }, markHeadword(ex.en, w.word, make)), ex.ko && h('small', { class: 'ex-ko' }, h('span', null, ex.ko)));
}
const meanings = (w) => bySense(w).senses.map((s, _, all) => h('p', { class: 'meaning' }, all.length > 1 && h('i', { class: 'sense-no' }, s.n), posMark(s.pos), s.ko));
const wordList = (rows) => h('ol', { class: 'result-list' }, rows.map(({ w, note, bad }) => h('li', { class: bad ? 'bad' : '' },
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
  const b = board(id, h('h1', null, '플래시카드'), [viewToggles(() => b.applyPrefs()), button('섞기', () => restart(shuffle(words)), 'small')]);

  const move = (step) => { i = Math.min(Math.max(i + step, 0), words.length); open = false; draw(); };
  const flip = () => { open = !open; draw(); };
  const sort = (known) => { if (!known) unknown.push(words[i]); move(1); };
  const restart = (list) => { words = list; i = 0; open = false; unknown = []; draw(); };

  function draw() {
    const total = words.length;
    b.progress(Math.min(i, total), total, i < total ? `${i + 1} / ${total}` : '');
    if (i >= total) {
      b.show({
        mode: 'finish',
        question: total ? [h('h2', { class: 's-title' }, '끝까지 봤어요'), h('p', { class: 's-sub' }, unknown.length ? `${total}단어 중 ${unknown.length}단어가 아직 헷갈려요.` : `${total}단어를 모두 알고 있어요.`)]
          : h('h2', { class: 's-title' }, '이 범위에 단어가 없어요'),
        answer: wordList(words.map((w) => ({ w, bad: unknown.includes(w), note: unknown.includes(w) && '모름' }))),
        actions: [button('처음부터', () => restart(scopedWords(d))), unknown.length > 0 && button(`모르는 ${unknown.length}단어만 다시`, () => restart(unknown), 'primary')],
      });
      return;
    }
    const w = words[i];
    b.show({
      mode: 'cards', question: bigWord(w.word), tool: wordTools(id, w),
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

/** 영어 쓰기. 몇 글자인지는 알려 주지 않고 첫 글자만 알려 준다. */
function englishBox(w) {
  const hintText = `${w.word[0]}(으)로 시작해요`;
  const input = h('input', { ...inputProps, lang: 'en', 'aria-label': `영어 단어 입력. ${hintText}`, placeholder: hintText });
  const tip = h('p', { class: 'hint', role: 'status' });
  input.addEventListener('input', () => { tip.textContent = HANGUL.test(input.value) ? '한글로 입력되고 있어요. 한/영 키를 눌러 주세요.' : ''; });
  return {
    input, el: h('div', { class: 'spell-box' }, input, tip), value: () => input.value.trim(),
    /** 정답을 흐리게 깔아 따라 쓰게 한다. */
    trace() { input.value = ''; input.placeholder = w.word; input.focus(); },
  };
}

function koreanBox() {
  const input = h('input', { ...inputProps, lang: 'ko', 'aria-label': '뜻 입력', placeholder: '뜻을 하나만 써도 돼요' });
  return { input, el: h('div', { class: 'spell-box' }, input), value: () => input.value.trim() };
}

// ── 3단계 반복 ─────────────────────────────────────────────

// 테스트에서 틀린 단어만 모아 학습할 때 쓰는 임시 구간. 주소는 /learn/1/w
let wrongOnly = { id: '', ids: [] };

/** 구간 줄: 구간마다 이 단계를 끝냈는지 보여주고, 한 구간의 단어 수를 바꾼다. */
function sectionBar(id, no, list, now, passed) {
  const sizes = [...new Set([5, 10, 15, 20, 30, sectionSize()])].filter(Boolean).sort((a, b) => a - b);
  return [
    h('nav', { class: 'sections', 'aria-label': '학습 구간' },
      now === 'w' && h('a', { class: 'section', href: `#/d/${id}/learn/${no}/w`, 'aria-current': 'true' }, '틀린 단어'),
      list.map((s, i) => {
        const done = s.words.every(passed);
        return h('a', { class: `section ${done ? 'done' : ''}`, href: `#/d/${id}/learn/${no}/${i + 1}`, 'aria-current': i === now ? 'true' : null, 'aria-label': `${s.from}번부터 ${s.to}번${done ? ', 완료' : ''}` }, `${s.from}~${s.to}`, done && icon('check'));
      })),
    h('select', {
      'aria-label': '한 구간의 단어 수', onchange: (e) => { setSectionSize(Number(e.target.value)); const path = `/d/${id}/learn/${no}`; location.hash.slice(1) === path ? refresh() : go(path); },
    }, sizes.map((n) => h('option', { value: String(n), selected: n === sectionSize() }, `${n}개씩`)), h('option', { value: '0', selected: !sectionSize() }, '나누지 않기'))];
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

  const b = board(id,
    h('nav', { class: 's-tabs', 'aria-label': '학습 단계' }, STAGE_NAMES.map((name, i) => h('a', { href: `#/d/${id}/learn/${i + 1}/${here}`, 'aria-current': i + 1 === no ? 'page' : null }, name))),
    [no === 3 && segment('쓸 것', prefs.write, [['en', '영어 쓰기'], ['ko', '뜻 쓰기']], (v) => { setPref('write', v); draw(); }),
      viewToggles(() => b.applyPrefs())]);

  const pass = () => { store.recordStudy(id, queue.current.id, { [key]: true }); queue.pass(); draw(); };
  const fail = () => { queue.fail(); draw(); };
  const wrong = () => { const w = queue.current; misses.set(w.id, (misses.get(w.id) || 0) + 1); store.addWrong(id, w.id); };

  function draw() {
    clearTimeout(timer);
    keys = null;
    b.progress(before + queue.done, scope.length);
    b.bar.replaceChildren(...sectionBar(id, no, list, now, passed));
    const w = queue.current;
    if (w) [memorize, recall, prefs.write === 'ko' ? writeMeaning : spell][no - 1](w); else finish();
  }

  function finish() {
    const next = now === 'w' ? null : list[now + 1];
    const again = () => { store.resetStages(id, scope.map((x) => x.id)); const path = `/d/${id}/learn/1/${here}`; location.hash.slice(1) === path ? refresh() : go(path); };
    const label = now === 'w' ? '틀린 단어' : `${list[now].from}~${list[now].to}번`;
    const nextSection = next && button(`다음 구간 ${next.from}~${next.to}번`, () => go(`/d/${id}/learn/${no === 3 ? 1 : no}/${now + 2}`), no === 3 ? 'primary' : '');
    b.show({
      mode: 'finish',
      question: [h('h2', { class: 's-title' }, `${label} ${STAGE_NAMES[no - 1]} 완료`),
        h('p', { class: 's-sub' }, misses.size ? `${scope.length}단어 통과, ${misses.size}단어는 한 번 이상 틀렸어요.` : `${scope.length}단어를 모두 통과했어요.`)],
      answer: wordList([...scope].sort((x, y) => (misses.get(y.id) || 0) - (misses.get(x.id) || 0)).map((w) => ({ w, bad: misses.has(w.id), note: misses.has(w.id) && `${misses.get(w.id)}번 틀림` }))),
      actions: [button('이 구간 처음부터', again), nextSection,
        no < 3 ? button(`이 구간 ${STAGE_NAMES[no]}`, () => go(`/d/${id}/learn/${no + 1}/${here}`), 'primary')
          : !next && button('간단 테스트', () => go(`/d/${id}/test`), 'primary')],
    });
  }

  function memorize(w) {
    const base = { question: bigWord(w.word), tool: wordTools(id, w) };
    const no_ = () => { wrong(); fail(); };
    const open = () => {
      b.show({ ...base, mode: 'question', answer: senseList(w), actions: [button('모르겠어요', no_, 'no', 'Space'), button('알아요', pass, 'primary', 'Enter')] });
      keys = (e) => answerKey(e, no_, pass);
    };
    b.show({ ...base, mode: 'question', answer: hiddenSenses(w, open), actions: [button('뜻 확인', open, 'primary', 'Space')] });
    keys = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !onButton(e)) { e.preventDefault(); open(); } };
  }

  function recall(w) {
    const choices = makeChoices(w, d.words);
    let picked = false;
    const buttons = choices.map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => choose(i) }, h('kbd', null, i + 1), h('span', null, briefMeaning(c))));
    const choose = (i) => {
      if (picked || !choices[i]) return;
      picked = true;
      buttons.forEach((x, j) => { x.disabled = true; if (choices[j] === w) { x.classList.add('right'); x.append(icon('check')); } else x.classList.add('off'); });
      if (choices[i] === w) { timer = setTimeout(pass, 650); return; }
      buttons[i].classList.add('wrong');
      wrong();
      // 틀리면 파란 판에 뜻과 예문을 모두 펼친다.
      b.show({ mode: 'question missed', question: [bigWord(w.word), senseList(w)], tool: wordTools(id, w), answer: h('div', { class: 'choices' }, buttons), actions: [button('다음', fail, 'primary', 'Enter')] });
      keys = (e) => { if (e.key === 'Enter' && !onButton(e)) fail(); };
      b.act.lastChild.focus();
    };
    b.show({
      mode: 'question', question: [bigWord(w.word), exampleOf(w, (t) => h('b', null, t))].filter(Boolean), tool: wordTools(id, w),
      answer: h('div', { class: 'choices' }, buttons),
    });
    keys = (e) => { if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1); };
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
    const box = englishBox(w);
    const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
    let missed = false;
    const reveal = () => {
      const mine = box.value();
      if (!missed) { missed = true; wrong(); speak(w.word); }
      form.classList.add('missed');
      feedback.replaceChildren(...[h('p', { class: 'mine' }, mine ? ['내가 쓴 답 ', h('s', null, mine)] : '정답'), h('p', { class: 'answer' }, w.word), h('p', { class: 'hint' }, '한 번 따라 쓰면 다음으로 넘어가요.')]);
      box.trace();
    };
    const form = writing({
      question: [h('div', { class: 'prompt' }, meanings(w)), exampleOf(w, () => h('span', { class: 'blank' }))].filter(Boolean),
      tool: [], box, extra: feedback, giveUp: reveal,
      onsubmit: () => {
        if (!box.input.value.trim()) { box.input.focus(); return; }
        const ok = checkSpelling(w.word, box.value());
        if (ok && missed) { fail(); return; }
        if (!ok) { reveal(); return; }
        box.input.disabled = true;
        form.classList.add('right');
        speak(w.word);
        timer = setTimeout(pass, 700);
      },
    });
  }

  /** 영어를 보고 뜻 쓰기. 우리말 답은 표현이 다양해서, 다르게 썼으면 스스로 맞았는지 고르게 한다. */
  function writeMeaning(w) {
    const box = koreanBox();
    const base = { question: [bigWord(w.word), exampleOf(w, (t) => h('b', null, t))].filter(Boolean), tool: wordTools(id, w) };
    const reveal = () => {
      const mine = box.value();
      const no_ = () => { wrong(); fail(); };
      b.show({
        ...base, mode: 'question missed-ko',
        answer: h('div', { class: 'mine-box' }, mine && h('p', { class: 'mine' }, '내가 쓴 답 ', h('b', null, mine)), senseList(w)),
        actions: [button(mine ? '틀렸어요' : '다음', no_, mine ? 'no' : 'primary', mine ? '1' : 'Enter'), mine && button('맞게 썼어요', pass, 'primary', '2')],
      });
      keys = (e) => { if (mine ? e.key === '1' : e.key === 'Enter' && !onButton(e)) no_(); else if (mine && e.key === '2') pass(); };
    };
    const form = writing({
      ...base, box, giveUp: () => { box.input.value = ''; reveal(); },
      onsubmit: () => {
        if (!box.value()) { box.input.focus(); return; }
        if (!checkMeaning(w, box.value())) { reveal(); return; }
        box.input.disabled = true;
        form.classList.add('right');
        form.append(h('div', { class: 'also' }, meanings(w)));
        timer = setTimeout(pass, 1100);
      },
    });
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  queueMicrotask(() => b.el.isConnected && b.el.querySelector('.spell')?.focus());
  draw();
  return b.el;
}

// ── 간단 테스트 ────────────────────────────────────────────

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
  const b = board(id, h('h1', null, '간단 테스트'), viewToggles(() => b.applyPrefs()));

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
          mode: 'question', question: [h('div', { class: 'prompt' }, meanings(w)), exampleOf(w, () => h('span', { class: 'blank' }))].filter(Boolean),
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
      b.show({
        mode: 'finish',
        question: [h('p', { class: 's-sub' }, '테스트 결과'), h('p', { class: 's-score' }, h('b', null, right), ` / ${words.length}`), h('p', { class: 's-sub' }, wrong.length ? `${wrong.length}단어를 틀렸어요.` : '모두 맞혔어요.')],
        answer: wordList((wrong.length ? wrong : words.map((w) => ({ w }))).map(({ w, given }) => ({ w, bad: wrong.length > 0, note: wrong.length > 0 && (given ? `내 답: ${given}` : '답을 쓰지 않음') }))),
        actions: [button('다시 테스트', setup), wrong.length > 0 && button('틀린 단어 학습', () => {
          wrongOnly = { id, ids: wrong.map((x) => x.w.id) };
          store.resetStages(id, wrongOnly.ids);
          go(`/d/${id}/learn/1/w`);
        }, 'primary')],
      });
    };
    ask();
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  if (pool.length) setup();
  else b.show({ mode: 'finish', question: h('h2', { class: 's-title' }, '문제를 낼 단어가 없어요'), actions: [button('돌아가기', () => go(`/d/${id}`), 'primary')] });
  return b.el;
}
