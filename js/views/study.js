// 플래시카드, 3단계 반복 학습, 간단 테스트
import { h, topbar, posMark, go, soundButton, starButton, speak, senseList, markHeadword, setKeys, refresh, segment } from '../ui.js';
import * as store from '../store.js';
import { shuffle, makeChoices, checkSpelling, pickQuestions, LoopQueue } from '../quiz.js';
import { briefMeaning, bySense } from '../word.js';
import { headwordPattern } from '../importer.js';
import { scopedWords, scopeOf, sections, sectionSize, setSectionSize } from '../scope.js';
import { missing } from './deck.js';

const STAGE_NAMES = ['암기', '리콜', '스펠'];
const button = (text, onclick, cls = '', key) => h('button', { type: 'button', class: `btn ${cls}`, onclick }, text, key && h('kbd', null, key));
/** 넓은 화면에서는 왼쪽에 문제, 오른쪽에 답을 놓는다. */
const side = (...content) => h('div', { class: 'q-side' }, content);
const progressBar = (done, total) => h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done) },
  h('i', { style: `width:${total ? (done / total) * 100 : 0}%` }));
const shell = (title, id, stage, bar) => h('div', { class: 'study' }, topbar(title, `/d/${id}`), bar, stage);
const finish = (title, text, ...actions) => h('section', { class: 'empty finish' }, h('h2', null, title), h('p', null, text), h('div', { class: 'row' }, actions));
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
const onButton = (e) => e.target.closest?.('button, a, summary');

// ── 플래시카드 ─────────────────────────────────────────────

export function cardsView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  let words = scopedWords(d);
  let i = 0, open = false, unknown = [];
  const stage = h('main', { class: 'stage' });

  const move = (step) => { i = Math.min(Math.max(i + step, 0), words.length); open = false; draw(); };
  const flip = () => { open = !open; draw(); };
  const sort = (known) => { if (!known) unknown.push(words[i]); move(1); };
  const restart = (list) => { words = list; i = 0; open = false; unknown = []; draw(); };

  function draw() {
    if (!words.length) { stage.replaceChildren(finish('카드가 없어요', '이 범위에 단어가 없습니다.', button('돌아가기', () => go(`/d/${id}`)))); return; }
    if (i >= words.length) {
      stage.replaceChildren(finish('끝까지 봤어요', unknown.length ? `${words.length}단어 중 ${unknown.length}단어가 아직 헷갈려요.` : `${words.length}단어를 모두 알고 있어요.`,
        unknown.length > 0 && button(`모르는 ${unknown.length}단어만 다시`, () => restart(unknown), 'primary'),
        button('처음부터', () => restart(scopedWords(d))), button('돌아가기', () => go(`/d/${id}`))));
      return;
    }
    const w = words[i];
    const p = store.wordProgress(id, w.id);
    stage.replaceChildren(
      progressBar(i, words.length),
      h('div', { class: 'stage-meta' }, h('span', null, `${i + 1} / ${words.length}`),
        button('섞기', () => restart(shuffle(words)), 'small')),
      h('article', { class: `card ${open ? 'open' : ''}`, onclick: (e) => { if (!onButton(e)) flip(); } },
        h('div', { class: 'card-tools' }, soundButton(w.word), starButton(p.star, (on) => store.setStar(id, w.id, on))),
        h('p', { class: 'card-word' }, w.word),
        open ? senseList(w) : h('button', { class: 'reveal', type: 'button', onclick: flip }, '뜻 보기')),
      h('div', { class: 'answers' }, button('몰라요', () => sort(false), 'no', '1'), button('알아요', () => sort(true), 'yes', '2')));
  }
  setKeys((e) => {
    if (i >= words.length || typing(e)) return;
    if (e.key === ' ') { if (onButton(e)) return; e.preventDefault(); flip(); }
    else if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (e.key === '1') sort(false);
    else if (e.key === '2') sort(true);
  });
  draw();
  return shell('플래시카드', id, stage);
}

// ── 3단계 반복 ─────────────────────────────────────────────

/** 뜻과 예문 빈칸. 스펠 단계와 테스트의 단어 쓰기에서 쓴다. */
function spellPrompt(w) {
  const { senses } = bySense(w);
  const re = headwordPattern(w.word);
  const ex = re && w.ex.find((e) => re.test(e.en));
  const blank = () => h('span', { class: 'blank' });
  return h('div', { class: 'prompt' },
    senses.map((s) => h('p', { class: 'meaning' }, senses.length > 1 && h('i', { class: 'sense-no' }, s.n), posMark(s.pos), s.ko)),
    ex && h('p', { class: 'example' }, h('span', { class: 'en' }, markHeadword(ex.en, w.word, blank)), ex.ko && h('small', null, ex.ko)),
    // 뜻이 비슷한 단어가 많아서 첫 글자와 길이를 알려 준다.
    h('p', { class: 'hint' }, `${w.word[0]}(으)로 시작, ${w.word.replace(/[^A-Za-z]/g, '').length}글자`));
}
const spellInput = () => h('input', {
  type: 'text', class: 'spell', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': '영어 단어 입력',
});

// 테스트에서 틀린 단어만 모아 학습할 때 쓰는 임시 구간. 주소는 /learn/1/w
let wrongOnly = { id: '', ids: [] };

/** 위쪽 구간 줄: 구간마다 이 단계를 끝냈는지 보여주고, 한 구간의 단어 수를 바꾼다. */
function sectionBar(id, no, list, now, passed) {
  const sizes = [...new Set([5, 10, 15, 20, 30, sectionSize()])].filter(Boolean).sort((a, b) => a - b);
  const current = h('a', { class: 'section', href: `#/d/${id}/learn/${no}/w`, 'aria-current': 'true' }, '틀린 단어');
  return h('div', { class: 'section-bar' },
    h('nav', { class: 'sections', 'aria-label': '학습 구간' }, now === 'w' && current,
      list.map((s, i) => {
        const done = s.words.every(passed);
        return h('a', { class: `section ${done ? 'done' : ''}`, href: `#/d/${id}/learn/${no}/${i + 1}`, 'aria-current': i === now ? 'true' : null, 'aria-label': `${s.from}번부터 ${s.to}번${done ? ', 완료' : ''}` }, `${s.from}~${s.to}`);
      })),
    h('select', {
      'aria-label': '한 구간의 단어 수', onchange: (e) => { setSectionSize(Number(e.target.value)); const path = `/d/${id}/learn/${no}`; location.hash.slice(1) === path ? refresh() : go(path); },
    }, sizes.map((n) => h('option', { value: String(n), selected: n === sectionSize() }, `${n}개씩`)), h('option', { value: '0', selected: !sectionSize() }, '나누지 않기')));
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
  const stage = h('main', { class: 'stage' });
  let keys = null;
  let timer = 0;

  const pass = () => { store.recordStudy(id, queue.current.id, { [key]: true }); queue.pass(); draw(); };
  const fail = () => { queue.fail(); draw(); };
  const wrong = () => store.addWrong(id, queue.current.id);

  function draw() {
    clearTimeout(timer);
    keys = null;
    const w = queue.current;
    if (!w) {
      const next = now === 'w' ? null : list[now + 1];
      const again = () => { store.resetStages(id, scope.map((x) => x.id)); const path = `/d/${id}/learn/1/${here}`; location.hash.slice(1) === path ? refresh() : go(path); };
      const label = now === 'w' ? '틀린 단어' : `${list[now].from}~${list[now].to}번`;
      stage.replaceChildren(finish(`${label} ${STAGE_NAMES[no - 1]} 완료`, `${scope.length}단어를 모두 통과했어요.`,
        no < 3 ? button(`이 구간 ${no + 1}단계 ${STAGE_NAMES[no]}`, () => go(`/d/${id}/learn/${no + 1}/${here}`), 'primary')
          : !next && button('간단 테스트 보기', () => go(`/d/${id}/test`), 'primary'),
        next && button(`다음 구간 ${next.from}~${next.to}번${no === 3 ? ' 암기' : ''}`, () => go(`/d/${id}/learn/${no === 3 ? 1 : no}/${now + 2}`), no === 3 ? 'primary' : ''),
        button('이 구간 처음부터', again), button('돌아가기', () => go(`/d/${id}`))));
      bar.replaceWith(bar = sectionBar(id, no, list, now, passed));
      return;
    }
    const body = h('div', { class: 'question' });
    stage.replaceChildren(progressBar(before + queue.done, scope.length),
      h('div', { class: 'stage-meta' }, h('span', null, `${before + queue.done} / ${scope.length} 통과`), h('span', null, '틀리면 다시 나와요')), body);
    [memorize, recall, spell][no - 1](w, body);
  }

  const wordHead = (w) => h('div', { class: 'q-word' }, h('p', { class: 'card-word' }, w.word), soundButton(w.word));

  function memorize(w, body) {
    const answers = h('div', { class: 'answers' });
    const show = () => {
      answers.replaceChildren(button('모르겠어요', no_, 'no', '1'), button('알아요', pass, 'yes', '2'));
      body.replaceChildren(wordHead(w), side(senseList(w), answers));
      keys = (e) => { if (e.key === '1') no_(); else if (e.key === '2') pass(); };
    };
    const no_ = () => { wrong(); fail(); };
    body.append(wordHead(w), side(h('p', { class: 'hint center' }, '뜻을 떠올린 다음 확인하세요.'), h('div', { class: 'answers' }, button('뜻 확인', show, 'primary', 'Space'))));
    keys = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !onButton(e)) { e.preventDefault(); show(); } };
  }

  function recall(w, body) {
    const choices = makeChoices(w, d.words);
    const buttons = choices.map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => choose(i) }, h('kbd', null, i + 1), briefMeaning(c)));
    let picked = false;
    const choose = (i) => {
      if (picked || !choices[i]) return;
      picked = true;
      buttons.forEach((b, j) => { b.disabled = true; if (choices[j] === w) b.classList.add('right'); });
      if (choices[i] === w) { timer = setTimeout(pass, 600); return; }
      buttons[i].classList.add('wrong');
      wrong();
      panel.append(senseList(w), h('div', { class: 'answers' }, button('다음', fail, 'primary', 'Enter')));
      keys = (e) => { if (e.key === 'Enter' && !onButton(e)) fail(); };
      body.querySelector('.answers button').focus();
    };
    const panel = side(h('div', { class: 'choices' }, buttons));
    body.append(wordHead(w), panel);
    keys = (e) => { if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1); };
  }

  function spell(w, body) {
    const input = spellInput();
    const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
    let missed = false;
    const form = h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        if (!input.value.trim() && !missed) return;
        const ok = checkSpelling(w.word, input.value);
        if (ok && missed) { fail(); return; }
        if (ok) {
          input.disabled = true;
          form.classList.add('right');
          speak(w.word);
          timer = setTimeout(pass, 700);
          return;
        }
        reveal();
      },
    }, input, h('div', { class: 'answers' }, button('모르겠어요', () => reveal(), 'no'), h('button', { class: 'btn primary' }, '확인', h('kbd', null, 'Enter'))));
    const reveal = () => {
      if (!missed) { missed = true; wrong(); speak(w.word); }
      form.classList.add('wrong');
      feedback.replaceChildren(h('p', { class: 'card-word' }, w.word), h('p', { class: 'hint' }, '정답을 한 번 그대로 써 보면 다음으로 넘어가요.'));
      input.value = '';
      input.focus();
    };
    body.append(spellPrompt(w), side(feedback, form));
    input.focus();
  }

  let bar = sectionBar(id, no, list, now, passed);
  setKeys((e) => { if (!typing(e)) keys?.(e); });
  const page = shell(`${no}단계 ${STAGE_NAMES[no - 1]}`, id, stage, bar);
  draw();
  return page;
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
  const stage = h('main', { class: 'stage' });
  let keys = null;

  function setup() {
    keys = null;
    const history = store.tests(id).slice(0, 5);
    const counts = [10, 20, 30].filter((n) => n < pool.length);
    // 저장해 둔 문항 수보다 단어가 적으면 전체를 낸다.
    count = counts.includes(testOptions.count) ? testOptions.count : 0;
    const starred = pool.filter(isStarred).length;
    stage.replaceChildren(h('section', { class: 'panel' },
      h('h2', null, '문제 유형'),
      segment('문제 유형', testOptions.type, [['choice', '뜻 고르기'], ['spell', '단어 쓰기'], ['mix', '섞어서']], (v) => setTest('type', v)),
      h('h2', null, '문항 수'),
      segment('문항 수', count, [...counts.map((n) => [n, `${n}문제`]), [0, `전체 ${pool.length}`]], (v) => { count = v; setTest('count', v); }),
      h('h2', null, '출제 순서'),
      segment('출제 순서', testOptions.order, [['random', '랜덤'], ['order', '단어장 순서'], ['star', '북마크 우선']], (v) => setTest('order', v)),
      h('p', { class: 'hint' }, starred ? `이 범위에 북마크한 단어가 ${starred}개 있어요.` : '이 범위에는 아직 북마크한 단어가 없어요.'),
      button('테스트 시작', run, 'primary wide')),
    history.length > 0 && h('section', { class: 'panel' }, h('h2', null, '지난 점수'),
      h('ul', { class: 'history' }, history.map((t) => h('li', null, h('b', null, `${t.right} / ${t.total}`),
        h('span', null, `${t.group || '전체'}, ${new Date(t.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}`))))));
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
      const choice = testOptions.type === 'choice' || (testOptions.type === 'mix' && i % 2 === 0);
      const body = h('div', { class: 'question' });
      stage.replaceChildren(progressBar(i, words.length), h('div', { class: 'stage-meta' }, h('span', null, `${i + 1} / ${words.length}`)), body);
      if (choice) {
        const choices = makeChoices(w, d.words);
        const choose = (c) => next(c === w, briefMeaning(c));
        body.append(h('div', { class: 'q-word' }, h('p', { class: 'card-word' }, w.word)),
          side(h('div', { class: 'choices' }, choices.map((c, n) => h('button', { type: 'button', class: 'choice', onclick: () => choose(c) }, h('kbd', null, n + 1), briefMeaning(c))))));
        keys = (e) => { const c = /^[1-4]$/.test(e.key) && choices[e.key - 1]; if (c) choose(c); };
      } else {
        keys = null;
        const input = spellInput();
        body.append(spellPrompt(w), side(h('form', { onsubmit: (e) => { e.preventDefault(); next(checkSpelling(w.word, input.value), input.value.trim()); } },
          input, h('div', { class: 'answers' }, h('button', { class: 'btn primary' }, '다음', h('kbd', null, 'Enter'))))));
        input.focus();
      }
    };
    const result = () => {
      keys = null;
      const right = words.length - wrong.length;
      store.addTest(id, { type: testOptions.type, group: scopeOf(d), total: words.length, right });
      stage.replaceChildren(
        finish(`${right} / ${words.length}`, wrong.length ? `${wrong.length}단어를 틀렸어요.` : '모두 맞혔어요.',
          wrong.length > 0 && button(`틀린 ${wrong.length}단어 다시 학습`, () => {
            wrongOnly = { id, ids: wrong.map((x) => x.w.id) };
            store.resetStages(id, wrongOnly.ids);
            go(`/d/${id}/learn/1/w`);
          }, 'primary'),
          button('다시 테스트', setup), button('돌아가기', () => go(`/d/${id}`))),
        wrong.length > 0 && h('ul', { class: 'wrong-list' }, wrong.map(({ w, given }) => h('li', null,
          h('b', null, w.word), h('span', null, briefMeaning(w)), h('small', null, given ? `내 답: ${given}` : '답을 쓰지 않음')))));
    };
    ask();
  }

  setKeys((e) => { if (!typing(e)) keys?.(e); });
  if (pool.length) setup();
  else stage.append(finish('문제를 낼 단어가 없어요', '단어장에 단어를 먼저 추가해 주세요.', button('돌아가기', () => go(`/d/${id}`))));
  return shell('간단 테스트', id, stage);
}
