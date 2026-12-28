// 3단계 학습. 단어, 유반의어, 예문을 저마다 암기, 리콜, 스펠 차례로 한다. 틀린 문제는 맞힐 때까지 다시 나온다.
import { chime } from '../audio.js';
import { h, icon, go, refresh, segment, prefs, setPref, toggleRow, prepareSpeech, senseList, soundButton } from '../ui.js';
import { rise, thumb } from '../motion.js';
import * as store from '../store.js';
import { shuffle, meaningParts, LoopQueue } from '../quiz.js';
import { scopedWords, scopeOf, sections, sectionName, sectionSize } from '../scope.js';
import { stagesOf, SUBJECTS, wordsFor, subjectsIn, learnPath } from '../course.js';
import { missing, sizeSelect } from './deck.js';
import { ask } from './ask.js';
import { board, button, onKey, answerKey, autoRows, knowRow, doneMark, bigWord, blank, inBold, meaning, relatedList, sentence, wordList, rivals, nothing } from './board.js';
import { briefMeaning } from '../word.js';

// 테스트에서 틀린 단어만 모아 학습할 때 쓰는 임시 구간. 주소는 /learn/1/w
let wrongOnly = { id: '', ids: {} };
/** @param missed [과목, 단어 id]들. 유반의어로 틀린 단어는 유반의어를, 예문으로 틀린 단어는 예문을 다시 공부한다. */
export function learnWrong(id, missed) {
  const ids = {};
  for (const what of Object.keys(SUBJECTS)) {
    const some = [...new Set(missed.filter(([k]) => k === what).map(([, wordId]) => wordId))];
    if (some.length) { ids[what] = some; store.resetStages(id, some, what); }
  }
  wrongOnly = { id, ids };
  go(learnPath(id, Object.keys(ids)[0], 1, 'w'));
}

// 세 단계를 이어서 계속 반복할 때, 다음 단계 화면으로 넘겨줄 바퀴 수
let lap = { at: '', round: 1 };

/** 리콜과 스펠에서 낼 문제 유형 */
const KIND = { s2: () => 'choice', s3: () => (prefs.write === 'ko' ? 'write' : 'spell'), r2: () => 'rel', r3: () => 'relw', e2: () => 'blank', e3: () => 'blankw' };

export function learnView(id, stage, sectionNo) {
  const d = store.deck(id);
  if (!d) return missing();
  const what = SUBJECTS[stage[0]] ? stage[0] : 's';
  const no = Number(stage.at(-1));
  const key = `${what}${no}`;
  if (prefs.what !== what) setPref('what', what);
  const others = rivals(d);
  const itemsOf = (w) => SUBJECTS[what].items(w, no);
  const passed = (w) => store.passed(d, w.id, key);
  const usable = scopedWords(d).filter((w) => w.senses.length);
  // 구간은 단어장 화면과 똑같이 나누고, 공부할 것이 없는 구간은 건너뛴다.
  const list = sections(usable, sectionSize()).map((s, i) => ({ no: i + 1, all: s.words, words: wordsFor(s.words, what, no) }));
  const open = list.filter((s) => s.words.length);
  const wrongWords = (k) => (wrongOnly.id === id && wrongOnly.ids[k] ? d.words.filter((w) => wrongOnly.ids[k].includes(w.id)) : []);
  const missedWords = wordsFor(wrongWords(what), what, no);
  // 구간을 고르지 않았으면 아직 안 끝난 첫 구간부터 한다.
  const now = sectionNo === 'w' && missedWords.length ? null
    : open.find((s) => s.no === Number(sectionNo)) || open.find((s) => !s.words.every(passed)) || open[0] || list[0];
  const scope = now ? now.words : missedWords;
  const here = now ? now.no : 'w';
  const path = (to, at = here, subject = what) => learnPath(id, subject, to, at);
  const total = scope.reduce((n, w) => n + itemsOf(w).length, 0);

  let queue, left, misses, helped;
  const place = `${id}/${what}/${here}`;
  let round = lap.at === place ? lap.round : 1;
  lap.at = '';
  /** 한 바퀴를 새로 시작한다. last는 방금 맞힌 단어. 바로 이어서 또 나오지 않게 뒤로 보낸다. */
  function begin(words, last) {
    const cards = shuffle(words.flatMap((w) => itemsOf(w).map((item) => ({ w, item }))));
    if (last && cards[0]?.w === last) cards.push(cards.shift());
    queue = new LoopQueue(cards);
    left = new Map(words.map((w) => [w.id, itemsOf(w).length]));   // 한 단어에서 나온 문제를 모두 맞혀야 통과다
    misses = new Map();     // 단어 id → 틀린 횟수
    helped = new Set();     // 힌트를 보고 맞힌 단어
  }
  begin(scope.filter((w) => !passed(w)));
  const again = (next = round, last) => { round = next; begin(scope, last); };
  if (prefs.loop && !queue.current) again();

  // ── 머리글 ──
  const link = (cls, name, to, on, done) => h('a', { class: `${cls} ${done ? 'done' : ''}`, href: `#${to}`, 'aria-current': on ? 'page' : null, 'aria-label': done ? `${name}, 완료` : null }, name, done && icon('check'));
  const tabs = h('nav', { class: 's-tabs', 'aria-label': '학습 단계' }, stagesOf(what).map((name, i) => link('', name, path(i + 1), i + 1 === no)));
  thumb(tabs, '학습 단계', '[aria-current]');
  const subjects = now ? subjectsIn(usable) : Object.keys(SUBJECTS).filter((k) => wordsFor(wrongWords(k), k, 1).length);
  const whatTabs = subjects.length > 1 && h('nav', { class: 'what-tabs', 'aria-label': '공부할 것' }, subjects.map((k) => link('', SUBJECTS[k].name, path(no, here, k), k === what)));
  if (whatTabs) thumb(whatTabs, '공부할 것', '[aria-current]');
  /** 구간 고르기. 넓은 화면에는 늘어놓고, 좁으면 목록에서 고른다. 끝낸 구간에는 체크를 단다. */
  const places = () => {
    if (open.length < 2 && now) return [];
    const rows = [...(now ? [] : [['w', '틀린 단어', false]]), ...open.map((s) => [s.no, sectionName(s.no), s.words.every(passed)])];
    const nav = h('nav', { class: 'sections', 'aria-label': '학습 구간' }, rows.map(([at, name, done]) => link('section', name, path(no, at), at === here, done)));
    thumb(nav, '구간', '[aria-current]');
    return [nav, h('select', { class: 'place', 'aria-label': '학습 구간', onchange: (e) => go(path(no, e.target.value)) }, rows.map(([at, name, done]) => h('option', { value: at, selected: at === here }, done ? `${name} ✓` : name)))];
  };
  const resize = () => { const to = path(no, ''); location.hash.slice(1) === to ? refresh() : go(to); };
  const word = (text) => h('span', null, text, h('span', { class: 'pc-only' }, ' 쓰기'));
  const b = board(id, tabs, {
    options: [open.length > 1 && h('span', { class: 'pc-only' }, sizeSelect(resize)),
      key === 's3' && segment('쓸 것', prefs.write, [['en', word('영어')], ['ko', word('뜻')]], (v) => { setPref('write', v); draw(); })],
    settings: () => [h('div', { class: 'field phone-only' }, h('span', null, '한 구간의 단어 수'), sizeSelect(() => { document.querySelector('dialog.pop')?.close(); resize(); })),
      what === 's' && knowRow(draw),
      no > 1 && autoRows(),
      h('div', { class: 'field' }, h('span', null, '계속 반복하면'), segment('계속 반복하면', prefs.loopBy, [['one', '이 단계만'], ['all', `암기부터 ${stagesOf(what)[2]}까지`]], (v) => setPref('loopBy', v))),
      no > 1 && toggleRow('발음 자동으로 듣기', 'sound', () => {}),
      toggleRow('맞고 틀릴 때 효과음', 'fx', () => {})],
    eyes: what === 's' ? ['ex', 'ko'] : what === 'e' ? ['exKo'] : [],
    onloop: () => { if (prefs.loop && !queue.current && scope.length) { again(round + 1); draw(); } else count(); },
  });

  // ── 문제 ──
  const right = (w, first) => {
    left.set(w.id, left.get(w.id) - 1);
    if (!left.get(w.id)) store.pass(d, w.id, key, first && !misses.has(w.id) && !helped.has(w.id));
  };
  const wrong = (w) => { misses.set(w.id, (misses.get(w.id) || 0) + 1); store.miss(d, w.id, key); };
  /** 계속 반복할 때 다음으로 갈 단계. 공부할 것이 없는 단계는 건너뛴다. */
  const nextStage = () => (prefs.loopBy === 'one' ? no : [no % 3 + 1, (no + 1) % 3 + 1, no].find((k) => wordsFor(now ? now.all : wrongWords(what), what, k).length));
  const pass = () => {
    const { w } = queue.current;
    queue.pass();
    if (prefs.loop && !queue.current) {
      const to = nextStage();
      if (to !== no) { lap = { at: place, round: round + (to < no) }; go(path(to)); return; }
      again(round + 1, w);
      b.spin();
    }
    draw();
  };
  const fail = (gap) => { queue.fail(gap); draw(); };
  const count = () => b.progress(total - queue.queue.length, total, undefined, round);

  function draw() {
    count();
    b.bar.replaceChildren(...[whatTabs, ...places()].filter(Boolean));
    if (!scope.length) { b.show(nothing(id, { s: '이 범위에 단어가 없어요', r: '유의어나 반의어가 없어요', e: '예문이 없어요' }[what])); return; }
    if (!queue.current) { finish(); return; }
    const { w, item } = queue.current;
    // 지금 단어와 다음 단어의 소리부터 만든다. 유반의어는 누르면 들을 수 있으니 함께 만든다.
    const related = ({ w, item }) => (what === 'r' ? [...w.syn, ...w.ant].map((r) => ({ word: r.w, senses: [{ pos: item.pos }] })) : []);
    prepareSpeech([...queue.queue.flatMap((q) => [q.w, ...related(q)]), ...usable]);
    if (no === 1) { memorize(w, item); return; }
    ask(b, { kind: KIND[key](), w, item }, {
      pool: others, learn: true,
      onanswer: ({ ok, hinted }) => {
        if (!ok) { wrong(w); return ''; }
        if (!hinted) { right(w, true); return ''; }
        helped.add(w.id);   // 힌트를 보고 맞힌 문제는 통과시키지 않고 3개 뒤에 다시 낸다
        const gap = Math.min(3, queue.queue.length - 1);
        return gap ? `힌트를 봤으니 ${gap}개 뒤에 다시 나와요.` : '힌트를 봤으니 한 번 더 나와요.';
      },
      onnext: ({ ok, hinted }) => (ok && !hinted ? pass() : fail(hinted && ok ? 3 : undefined)),
    });
  }

  /** 가려 둔 것을 펼쳐 보고 스스로 아는지 매긴다. */
  function memorize(w, item) {
    const ring = (kind) => { if (prefs.fx) chime(kind); };
    const { question, answer, name, solved, n = 1 } = CARDS[what](w, item);
    const cover = h('div', { class: 'covered', onclick: () => open() }, answer);
    const open = () => {
      if (!cover.classList.contains('covered')) return;
      cover.className = 'opened';
      if (solved) b.ask.replaceChildren(solved());
      rise(cover.querySelectorAll('.sense, .ko-line'), { y: 14, step: 60 });
      const no_ = () => { ring('wrong'); wrong(w); fail(); };
      const yes = () => { ring('right'); right(w); pass(); };
      b.act.replaceChildren(button('모르겠어요', no_, 'no', 'Space'), button(n > 1 ? '다 알아요' : '알아요', yes, 'primary', 'Enter'));
      b.keys = (e) => answerKey(e, no_, yes);
    };
    b.show({ mode: `question memo ${what === 's' ? '' : `memo-${what}`}`, question, word: w, answer: cover, actions: [button(n > 1 ? `${name} ${n}개 확인` : `${name} 확인`, open, 'primary', 'Space')], keys: onKey([' ', 'Enter'], open) });
  }

  // ── 끝 ──
  function finish() {
    const nth = (s) => (open.length > 1 ? sectionName(s.no) : '');
    const name = !now ? '틀린 단어' : nth(now) || scopeOf(d) || (d.isSet ? d.name : '');
    /** 다른 단계로 가는 단추. s는 구간이고, 없으면 틀린 단어 */
    const step = (s, k) => [[s && nth(s), k[0] !== what && SUBJECTS[k[0]].name, stagesOf(k[0])[k[1] - 1]].filter(Boolean).join(' '), learnPath(id, k[0], k[1], s ? s.no : 'w')];
    const up = no < 3 && step(now, `${what}${no + 1}`);
    /** 이 구간에서 아직 안 끝낸 첫 단계 */
    const rest = (s) => Object.keys(SUBJECTS).flatMap((k) => [1, 2, 3].map((n) => `${k}${n}`)).find((k) => wordsFor(s.all, k[0], k[1]).some((w) => !store.passed(d, w.id, k)));
    const later = now ? open.slice(open.indexOf(now) + 1) : [];
    let steps;   // 맨 끝이 가장 하고 싶은 일이다
    if (d.isSet) steps = [up, later.length ? step(later[0], key) : ['홈으로', '/']];   // 모아 보기는 하던 단계로 다음 구간을 이어 간다
    else if (up) steps = [later.length > 0 && step(later[0], key), up];
    else {
      // 스펠까지 끝냈으면 같은 구간의 유반의어와 예문을 마저 하고 다음 구간으로 간다.
      const after = later.find(rest);
      // 틀린 단어를 공부하던 중이면 다른 과목에서 틀린 것을 이어서 한다.
      const next = !now && Object.keys(SUBJECTS).find((k) => wrongWords(k).some((w) => !store.passed(d, w.id, `${k}3`)));
      steps = [after && step(after, rest(after)), now && rest(now) && step(now, rest(now)), next && step(null, `${next}1`)];
      if (!steps.some(Boolean)) steps = [['테스트', `/d/${id}/test`]];
    }
    const buttons = [button('한 번 더', () => { again(1); draw(); }), ...steps.filter(Boolean).map(([text, to]) => button(text, () => go(to)))];
    buttons.at(-1).classList.add('primary');
    b.show({
      mode: 'finish',
      question: [doneMark(), h('h2', { class: 's-title' }, [name, what !== 's' && SUBJECTS[what].name, stagesOf(what)[no - 1], '완료'].filter(Boolean).join(' ')),
        h('p', { class: 's-sub' }, misses.size ? `${scope.length}단어 가운데 ${misses.size}단어를 틀렸다가 다시 맞혔어요.` : `${scope.length}단어를 모두 통과했어요.`)],
      answer: wordList([...scope].sort((x, y) => (misses.get(y.id) || 0) - (misses.get(x.id) || 0)).map((w) => ({
        w, bad: misses.has(w.id), note: misses.has(w.id) && `${misses.get(w.id)}번 틀림`,
        ...(what === 'r' && { text: [...w.syn, ...w.ant].map((r) => r.w).join(', ') }),
      }))),
      actions: buttons,
    });
  }

  queueMicrotask(() => b.el.isConnected && b.el.querySelector('.spell')?.focus());
  draw();
  return b.el;
}

/** 암기 카드. question은 처음부터 보이는 것, answer는 눌러야 보이는 것, n은 외워야 하는 개수 */
const CARDS = {
  s: (w) => ({ question: bigWord(w), answer: senseList(w), name: '뜻', n: meaningParts(w, prefs.know).length }),
  r: (w) => ({ question: bigWord(w), answer: relatedList(w), name: !w.ant.length ? '유의어' : w.syn.length ? '유반의어' : '반의어', n: w.syn.length + w.ant.length }),
  // 빈칸에 들어갈 말을 떠올린 뒤, 채운 문장과 그 단어의 뜻을 본다.
  e: (w, { ex }) => {
    const solved = () => {
      const el = sentence(w, ex, inBold);
      const listen = soundButton(ex.en);
      if (listen) { listen.setAttribute('aria-label', '예문 듣기'); el.firstChild.append(' ', listen); }
      return el;
    };
    // 단어의 뜻은 이 예문에 쓰인 것만 보여 준다.
    const sense = w.senses.length === 1 ? w.senses[0] : w.senses.find((s) => s.n === ex.n);
    return {
      question: sentence(w, ex, blank), solved, name: '빈칸',
      answer: h('div', { class: 'told' }, h('div', { class: 'ko-line' }, h('b', null, w.word), sense ? meaning(sense) : h('p', { class: 'meaning' }, h('span', { class: 'ko' }, briefMeaning(w))))),
    };
  },
};

learnView.white = true;
