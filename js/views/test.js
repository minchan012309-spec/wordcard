// 테스트. 한 단어에 한 문제씩 내고, 답하면 바로 맞았는지 알려 준다.
import { h, segment, chip, go, prepareSpeech, canSpeak, toggleRow } from '../ui.js';
import { countUp } from '../motion.js';
import * as store from '../store.js';
import { shuffle, dealQuestions, mixQuestions, relationsOf } from '../quiz.js';
import { briefMeaning } from '../word.js';
import { scopedWords, scopeOf } from '../scope.js';
import { usedIn, formIn } from '../course.js';
import { missing } from './deck.js';
import { ask } from './ask.js';
import { learnWrong } from './learn.js';
import { board, button, autoRows, knowRow, doneMark, wordList, pickFrom, fromBar, rivals, nothing } from './board.js';

const ANY = () => [{}];
const RELATED = (w) => relationsOf(w);
const SENTENCES = (w) => usedIn(w).map((ex) => ({ ex }));
/** 무엇을 [어떻게 답하는지, 이름] 묻는지. items(단어)는 낼 수 있는 문제들이고, 없으면 그 유형은 내지 않는다. */
const GROUPS = [
  ['뜻', ANY, [['choice', '객관식'], ['write', '주관식']]],
  ['단어', ANY, [['word', '객관식'], ['spell', '주관식'], ...(canSpeak ? [['listen', '듣고 쓰기']] : [])]],
  ['유반의어', RELATED, [['rel', '객관식'], ['relw', '주관식']]],
  ['예문 빈칸', SENTENCES, [['blank', '객관식'], ['blankw', '주관식']]],
];
const ITEMS = Object.fromEntries(GROUPS.flatMap(([, items, kinds]) => kinds.map(([kind]) => [kind, items])));
const TYPES = Object.keys(ITEMS);
/** 모두 섞을 때 과목(단어, 유반의어, 예문)마다 내는 문제: [객관식, 주관식]. 듣고 쓰기는 소리를 켜야 해서 섞지 않는다. */
const MIX = { s: [['choice', 'word'], ['write', 'spell']], r: [['rel'], ['relw']], e: [['blank'], ['blankw']] };
const mixItems = (w, subject) => ITEMS[MIX[subject][0][0]](w);
const subjectOf = ({ item }) => (item.words ? 'r' : item.ex ? 'e' : 's');
const fits = (w, type) => ITEMS[type](w).length > 0;

const KEY = 'wordcard:test';
/** mix는 단어, 유반의어, 예문을 모두 섞을지, answer는 섞을 때 답하는 방법(처음에는 객관식), now는 답하자마자 맞았는지 알려 줄지 */
const options = { mix: false, answer: 'pick', types: ['choice'], count: 20, order: 'random', now: true };
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  // 예전에는 유형을 하나만 고를 수 있었다.
  if (saved && !saved.types) saved.types = { spell: ['spell'], mix: ['choice', 'spell'] }[saved.type] || ['choice'];
  Object.assign(options, saved);
  options.types = TYPES.filter((k) => options.types.includes(k));
} catch { /* 처음이면 기본값 */ }
if (!options.types.length) options.types = ['choice'];
const setOption = (key, value) => { options[key] = value; localStorage.setItem(KEY, JSON.stringify(options)); };

export function testView(id) {
  const d = store.deck(id);
  if (!d) return missing();
  const all = scopedWords(d).filter((w) => w.senses.length);
  const others = rivals(d);
  let from = 'all';
  let count = 0;
  let redraw = () => {};
  const b = board(id, h('h1', null, '테스트'), { settings: () => [knowRow(() => redraw()), autoRows(), toggleRow('맞고 틀릴 때 효과음', 'fx', () => {})] });
  const groups = GROUPS.filter(([, items]) => all.some((w) => items(w).length));
  /** 이 단어장에서 낼 수 있는 유형 가운데 고른 것 */
  const chosen = () => { const can = groups.flatMap(([, , kinds]) => kinds.map(([k]) => k)); const on = options.types.filter((k) => can.includes(k)); return on.length ? on : ['choice']; };
  const subjects = Object.keys(MIX).filter((s) => all.some((w) => mixItems(w, s).length));
  const mixing = () => options.mix && subjects.length > 1;
  const pool = () => pickFrom(d, all, from).filter((w) => mixing() || chosen().some((t) => fits(w, t)));
  /** 낼 수 있는 문제 수. 유형을 고르면 단어마다 하나씩이고, 모두 섞으면 한 단어가 유반의어와 예문으로도 나온다. */
  const most = () => (mixing() ? pool().reduce((n, w) => n + subjects.reduce((m, s) => m + mixItems(w, s).length, 0), 0) : pool().length);

  function setup() {
    redraw = () => {};
    const title = h('h2', { class: 's-title' });
    const rows = h('div', { class: 'set-rows' });
    const start = button('테스트 시작', run, 'primary');
    const row = (name, el) => el && h('div', { class: 'set-row' }, h('h3', null, name), el);
    const draw = () => {
      const n = most();
      const counts = [10, 20, 30].filter((x) => x < n);
      // 저장해 둔 문항 수보다 단어가 적으면 전체를 낸다.
      count = counts.includes(options.count) ? options.count : 0;
      title.textContent = n ? `${count || n}문제를 풀어볼까요?` : '낼 수 있는 문제가 없어요';
      start.disabled = !n;
      const on = chosen();
      const pick = (k) => (yes) => {
        const next = TYPES.filter((x) => (x === k ? yes : on.includes(x)));
        if (!next.length) return false;
        setOption('types', next);
        draw();
      };
      rows.replaceChildren(...[
        row('문제 유형', h('div', { class: 'pick-kinds' },
          subjects.length > 1 && segment('문제 유형', mixing(), [[true, '모두 섞기'], [false, '직접 고르기']], (v) => { setOption('mix', v); draw(); }),
          !mixing() && h('div', { class: 'kinds' }, groups.map(([name, , kinds]) => h('div', { role: 'group', 'aria-label': `${name} 문제` }, h('span', null, name),
          h('div', { class: 'chips' }, kinds.map(([k, how]) => chip(how, on.includes(k), pick(k))))))))),
        mixing() && row('답하는 방법', segment('답하는 방법', options.answer, [['pick', '객관식'], ['write', '주관식'], ['both', '둘 다']], (v) => setOption('answer', v))),
        row('나올 단어', fromBar(d, all, from, (v) => { from = v; draw(); })),
        row('문항 수', counts.length > 0 && segment('문항 수', count, [...counts.map((x) => [x, String(x)]), [0, `전체 ${n}`]], (v) => { setOption('count', v); draw(); })),
        row('순서', segment('순서', options.order, [['random', '랜덤'], ['order', '단어장 순서'], ['star', '북마크 먼저']], (v) => setOption('order', v))),
        row('채점', segment('채점', options.now, [[true, '답하면 바로'], [false, '끝나고 한꺼번에']], (v) => setOption('now', v))),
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
    const how = { order: options.order, count, isStarred: (w) => store.wordProgress(id, w.id).star };
    const kindOf = (subject) => { const [pick, write] = MIX[subject]; return shuffle({ pick, write }[options.answer] || shuffle([pick, write])[0])[0]; };
    const questions = mixing()
      ? mixQuestions(pool(), { ...how, subjects, itemsOf: mixItems }).map((q) => ({ ...q, kind: kindOf(q.subject) }))
      : dealQuestions(pool(), { ...how, types: chosen(), fits }).map((q) => ({ ...q, item: shuffle(ITEMS[q.kind](q.w))[0] }));
    const words = questions.map((q) => q.w);
    prepareSpeech(words);
    const missed = [];
    let i = 0;
    let waiting = false;   // 답을 기다리는 중
    const next = () => {
      const q = questions[i];
      if (!q) { result(); return; }
      waiting = true;
      b.progress(i, words.length, `${i + 1} / ${words.length}`);
      ask(b, q, {
        pool: others, quiet: !options.now,
        onanswer: ({ ok, given }) => {
          waiting = false;
          if (!ok) missed.push({ ...q, given });
          // 유반의어를 틀린 것은 단어의 뜻을 틀린 것과 달라서, 틀린 단어와 복습 날짜에는 넣지 않는다.
          if (q.item.words) store.recordStudy(id, q.w.id); else store.recordAnswer(id, q.w.id, ok, true);
        },
        onnext: () => { i++; next(); },
      });
    };
    redraw = () => { if (waiting) next(); };   // 설정을 바꾸면 지금 문제를 다시 낸다
    const result = () => {
      redraw = () => {};
      const right = words.length - missed.length;
      if (!d.isSet) store.addTest(id, { type: mixing() ? 'mix' : chosen().join('+'), group: scopeOf(d), total: words.length, right });
      b.progress(0, 0);
      const score = h('b', null, right);
      const mine = (given) => (given.length ? ['내 답: ', given.flatMap((g, k) => [k > 0 && ', ', g.ok ? g.text : h('s', null, g.text)])] : '답을 쓰지 않음');
      const answer = ({ w, item }) => (item.words ? `${item.side === 'syn' ? '유의어' : '반의어'} ${item.words.join(', ')}` : item.ex ? `${formIn(w, item.ex)}: ${briefMeaning(w)}` : briefMeaning(w));
      b.show({
        mode: 'finish',
        question: [!missed.length && doneMark(), h('p', { class: 's-score' }, score, ` / ${words.length}`), h('p', { class: 's-sub' }, missed.length ? `${missed.length}문제를 틀렸어요.` : '모두 맞혔어요.')],
        answer: wordList(missed.length ? missed.map((q) => ({ w: q.w, text: answer(q), bad: true, below: true, note: mine(q.given) })) : [...new Set(words)].map((w) => ({ w }))),
        actions: [button('다시 테스트', setup), missed.length > 0
          ? button('틀린 단어 학습', () => learnWrong(id, missed.map((q) => [subjectOf(q), q.w.id])), 'primary')
          : button('돌아가기', () => go(`/d/${id}`), 'primary')],
      });
      countUp(score, right);
    };
    next();
  }

  if (all.length) setup(); else b.show(nothing(id, '문제를 낼 단어가 없어요'));
  return b.el;
}

testView.white = true;
