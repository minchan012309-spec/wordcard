import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSpelling, checkMeaning, gradeMeaning, meaningParts, makeParts, makeChoices, pickQuestions, dealQuestions, mixQuestions, LoopQueue } from '../js/quiz.js';
import { sections, saysRange, splitRange } from '../js/scope.js';
import { goodVoices, pickVoice } from '../js/voice.js';
import { applyMark, pieces, moveMarks, fieldsOf } from '../js/marks.js';
import { mergeDeck, mergeProgress, mergeWord, emptyWordProgress, same } from '../js/merge.js';

test('뜻 쓰기 채점: 뜻 하나만 맞아도 정답, 괄호와 대괄호는 너그럽게', () => {
  const w = (...ko) => ({ senses: ko.map((k, i) => ({ n: i + 1, pos: '동', ko: k })) });
  assert.ok(checkMeaning(w('버리다, 떠나다', '포기하다, 단념하다'), '포기하다'));
  assert.ok(checkMeaning(w('버리다, 떠나다'), ' 떠나다 '));
  assert.ok(checkMeaning(w('(진행) 절차, 순서; 처리 (방식)'), '절차'));
  assert.ok(checkMeaning(w('번역[통역]하다'), '통역하다'));
  assert.ok(checkMeaning(w('번역[통역]하다'), '번역하다'));
  assert.ok(!checkMeaning(w('버리다, 떠나다'), '설득하다'));
  assert.ok(!checkMeaning(w('버리다, 떠나다'), ''));
  assert.ok(!checkMeaning(w('버리다, 떠나다'), ', /'));
});

test('스펠 채점: 대소문자·공백·괄호·빗금은 너그럽게, 철자는 엄격하게', () => {
  assert.ok(checkSpelling('give up', ' Give  up '));
  assert.ok(checkSpelling('learn (to do)', 'learn'));
  assert.ok(checkSpelling('grey / gray', 'gray'));
  assert.ok(checkSpelling('well-known', 'well known'));
  assert.ok(checkSpelling("one's own", 'one’s own'));
  assert.ok(!checkSpelling('abandon', 'abandan'));
  assert.ok(!checkSpelling('abandon', ''));
});

test('반복 줄: 틀린 단어는 뒤에 다시 나오고, 다 맞혀야 끝난다', () => {
  const q = new LoopQueue([1, 2, 3, 4, 5, 6], 3);
  q.fail();
  assert.deepEqual(q.queue, [2, 3, 4, 1, 5, 6]);
  assert.equal(q.done, 0);
  while (q.current) q.pass();
  assert.equal(q.done, 6);
  const hinted = new LoopQueue([1, 2, 3, 4, 5, 6]);
  hinted.fail(3);   // 힌트를 본 단어는 3개 뒤에 다시 나온다
  assert.deepEqual(hinted.queue, [2, 3, 4, 1, 5, 6]);
  const one = new LoopQueue([1]);
  one.fail();
  assert.equal(one.current, 1);
});

test('뜻 쓰기 채점: 모두, 번호마다, 하나만', () => {
  const w = { senses: [{ n: 1, pos: '동', ko: '유래하다, 이끌어 내다; 추론하다 (from)' }, { n: 2, pos: '동', ko: '얻다' }] };
  const left = (r) => r.slots.filter((x) => !x.done).map((x) => x.text);
  // 따로 고르지 않으면 뜻을 모두 써야 맞는다
  assert.ok(!gradeMeaning(w, '추론').ok);
  assert.deepEqual(left(gradeMeaning(w, '유래하다, 얻다')), ['이끌어 내다', '추론하다 (from)']);
  assert.ok(gradeMeaning(w, '얻다 유래하다 이끌어내다 추론하다').ok);
  assert.ok(!gradeMeaning(w, '얻다 유래하다 이끌어내다 추론하다, 먹다').ok);   // 틀린 말이 섞이면 틀린다
  assert.ok(!gradeMeaning(w, '유래하다', 'each').ok);
  assert.ok(gradeMeaning(w, '얻다, 추론하다', 'each').ok);
  assert.ok(gradeMeaning(w, '추론', 'one').ok);
  assert.ok(gradeMeaning(w, '유래하기', 'one').ok);
  assert.deepEqual(gradeMeaning(w, '박탈하다', 'one').wrong, ['박탈하다']);
  assert.ok(!gradeMeaning({ senses: [{ n: 1, pos: '형', ko: '필요한' }] }, '필요 없는').ok);
  assert.ok(!gradeMeaning({ senses: [{ n: 1, pos: '동', ko: '늘이다' }] }, '늘리다').ok);
  assert.ok(gradeMeaning({ senses: [{ n: 1, pos: '동', ko: '받아들이다' }] }, '받아들리다').ok);   // 낱자 하나 잘못 침
  assert.ok(!gradeMeaning({ senses: [{ n: 1, pos: '동', ko: '들어가다' }] }, '들어오다').ok);
  assert.ok(gradeMeaning({ senses: [{ n: 1, pos: '동', ko: '약속[계약, 약혼]하다' }] }, '약속[계약, 약혼]하다').ok);
  // 번호가 달라도 같은 뜻은 한 번만 쓴다. 글자가 없는 뜻은 묻지 않는다.
  assert.deepEqual(meaningParts({ senses: [{ n: 1, pos: '동', ko: '충전하다' }, { n: 2, pos: '명', ko: '충전; ~' }, { n: 3, pos: '동', ko: '충전 하다' }] }), ['충전하다', '충전']);
});

test('여러 개 고르기: 뜻을 모두 쪼개 넣고 겹치는 오답은 넣지 않는다', () => {
  const w = (id, word, ko, syn = []) => ({ id, word, senses: [{ n: 1, pos: '동', ko }], syn: syn.map((x) => ({ n: 1, w: x })), ant: [], ex: [] });
  const target = w('1', 'derive', '유래하다, 이끌어 내다; 추론하다 (from)', ['stem']);
  const pool = [target, w('2', 'stem', '비롯되다'), w('3', 'infer', '추론하다'), w('4', 'run', '달리다'), w('5', 'eat', '먹다'), w('6', 'see', '보다'), w('7', 'hear', '듣다')];
  const parts = makeParts(target, pool);
  assert.equal(parts.length, 6);
  assert.deepEqual(parts.filter((x) => x.right).map((x) => x.text).sort(), ['유래하다', '이끌어 내다', '추론하다 (from)']);
  assert.ok(parts.every((x) => x.right || !/추론|비롯/.test(x.text)));
});

test('발음은 구글 음성이 기본이고, 없으면 장난용과 기계음을 피해 자연스러운 음성으로 읽는다', () => {
  const v = (name, lang = 'en-US') => ({ name, lang, voiceURI: name });
  const mac = [v('Albert'), v('Bells'), v('Daniel', 'en-GB'), v('Eddy (English (US))'), v('Samantha'), v('Yuna', 'ko-KR')];
  assert.equal(pickVoice(mac).name, 'Samantha');
  assert.equal(pickVoice([...mac, v('Google US English')]).name, 'Google US English');
  assert.equal(pickVoice([...mac, v('Ava (Premium)'), v('Google US English')]).name, 'Google US English');
  assert.equal(pickVoice([...mac, v('Ava (Premium)')]).name, 'Ava (Premium)');
  assert.equal(pickVoice(mac, 'Daniel').name, 'Daniel');
  assert.ok(goodVoices(mac).every((x) => !/Albert|Bells|Yuna/.test(x.name)));
  assert.equal(pickVoice([]), null);
});

test('병합: 단어마다 나중에 학습한 기록이 남고, 서로 다른 단어는 둘 다 남는다', () => {
  const p = (o) => ({ ...emptyWordProgress(), ...o });
  const pc = { id: 'd', w: { a: p({ s1: true, s2: true, at: 200 }), b: p({ s1: true, at: 100 }) }, tests: { t1: { score: 1 } } };
  const phone = { id: 'd', w: { a: p({ s1: true, at: 150, star: true, starAt: 300 }), c: p({ s1: true, at: 120 }) }, tests: { t2: { score: 2 } } };
  const m = mergeProgress(pc, phone);
  assert.ok(same(m, mergeProgress(phone, pc)), '합치는 순서와 무관해야 한다');
  assert.equal(m.w.a.s2, true);
  assert.equal(m.w.a.star, true);
  assert.deepEqual(Object.keys(m.w).sort(), ['a', 'b', 'c']);
  assert.deepEqual(Object.keys(m.tests).sort(), ['t1', 't2']);
  assert.ok(same(mergeWord(m.w.a, m.w.a), m.w.a));
});

test('병합: 단어장은 나중에 고친 쪽, 삭제도 마찬가지', () => {
  const a = { id: 'd', name: 'A', editedAt: 1 }, gone = { id: 'd', deleted: true, editedAt: 2 };
  assert.equal(mergeDeck(a, gone), gone);
  assert.equal(mergeDeck(gone, a), gone);
  assert.equal(mergeDeck(undefined, a), a);
});

test('객관식: 유의어와 뜻이 같은 단어는 오답 보기에서 뺀다', () => {
  const mk = (id, word, ko, syn = [], pos = '동') => ({ id, word, senses: [{ n: 1, pos, ko }], syn: syn.map((w) => ({ n: 1, w })) });
  const target = mk('a', 'abandon', '버리다', ['desert']);
  const pool = [target, mk('b', 'desert', '저버리다'), mk('c', 'dump', '버리다'), mk('d', 'keep', '지키다'),
    mk('e', 'run', '달리다'), mk('f', 'eat', '먹다'), mk('g', 'red', '빨간', [], '형')];
  for (let i = 0; i < 50; i++) {
    assert.deepEqual(makeChoices(target, pool).map((w) => w.id).sort(), ['a', 'd', 'e', 'f']);
  }
  assert.equal(makeChoices(target, [target]).length, 1);
});

test('학습 구간: 10개씩, 나머지는 마지막 구간', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const cut = (n, size) => sections(words(n), size).map((s) => [s.from, s.to]);
  assert.deepEqual(cut(47, 10), [[1, 10], [11, 20], [21, 30], [31, 40], [41, 47]]);
  assert.deepEqual(cut(23, 10), [[1, 10], [11, 20], [21, 23]]);
  assert.deepEqual(cut(10, 10), [[1, 10]]);
  assert.deepEqual(cut(47, 0), [[1, 47]]);
  for (const n of [1, 9, 11, 13, 14, 31, 100]) {
    const all = sections(words(n), 10);
    assert.deepEqual(all.flatMap((s) => s.words), words(n));
    for (const s of all) assert.deepEqual([s.words[0], s.words.at(-1)], [s.from, s.to]);
  }
});

test('테스트 순서: 랜덤, 단어장 순서, 북마크 우선', () => {
  const words = Array.from({ length: 30 }, (_, i) => i);
  const star = (w) => w % 10 === 3;
  assert.deepEqual(pickQuestions(words, 'order', 5, star), [0, 1, 2, 3, 4]);
  for (let i = 0; i < 20; i++) {
    const got = pickQuestions(words, 'star', 10, star);
    assert.deepEqual(got.slice(0, 3).sort((a, b) => a - b), [3, 13, 23]);
    assert.equal(new Set(got).size, 10);
  }
  assert.deepEqual(pickQuestions(words, 'random', 0, star).sort((a, b) => a - b), words);
});

test('테스트 유형: 고르게 섞고, 낼 수 있는 단어가 적은 유형도 빠지지 않는다', () => {
  const words = Array.from({ length: 40 }, (_, i) => i);
  // 유의어가 있는 단어는 네 개, 예문이 있는 단어는 열 개, 아무것도 낼 수 없는 단어가 하나
  const fits = (w, type) => w !== 20 && ({ rel: w >= 36, blank: w % 4 === 0 }[type] ?? true);
  const deal = (order, count, types = ['choice', 'rel']) => dealQuestions(words, { order, count, types, fits, isStarred: (w) => w === 7 });
  const times = (got, kind) => got.filter((q) => q.kind === kind).length;
  for (let i = 0; i < 300; i++) {
    const got = deal('random', 10);
    assert.equal(new Set(got.map((q) => q.w)).size, 10);
    assert.ok(got.every((q) => fits(q.w, q.kind)));
    assert.equal(times(got, 'rel'), 4);
    const three = deal('random', 9, ['choice', 'word', 'blank']);
    assert.deepEqual(['choice', 'word', 'blank'].map((k) => times(three, k)), [3, 3, 3]);
    assert.equal(deal('random', 0, ['rel', 'blank']).length, 12);   // 겹치는 단어(36)가 어디에 쓰이든 모두 나온다
    assert.equal(deal('star', 10)[0].w, 7);
  }
  assert.deepEqual(deal('order', 5).map((q) => [q.w, q.kind]), [0, 1, 2, 3, 4].map((w) => [w, 'choice']));   // 순서를 골랐으면 순서가 먼저다
  assert.deepEqual(deal('order', 4, ['choice', 'word']).map((q) => q.kind), ['choice', 'word', 'choice', 'word']);
  assert.equal(deal('random', 0).length, 39);
});

test('모두 섞기: 과목이 고르게 나오고, 같은 문제는 두 번 나오지 않는다', () => {
  const words = Array.from({ length: 12 }, (_, i) => i);
  const itemsOf = (w, s) => ({ s: [{ id: `s${w}` }], r: w < 5 ? [{ id: `r${w}` }] : [], e: w < 8 ? [{ id: `e${w}a` }, { id: `e${w}b` }] : [] })[s];
  const mix = (order, count, some = words) => mixQuestions(some, { order, count, subjects: ['s', 'r', 'e'], itemsOf, isStarred: (w) => w === 7 });
  for (let i = 0; i < 300; i++) {
    const nine = mix('random', 9);
    assert.equal(new Set(nine.map((q) => q.w)).size, 9);
    assert.deepEqual(['s', 'r', 'e'].map((s) => nine.filter((q) => q.subject === s).length), [3, 3, 3]);
    const all = mix('random', 0);
    assert.equal(all.length, 12 + 5 + 16);
    assert.equal(new Set(all.map((q) => q.item.id)).size, 33);
    assert.ok(all.slice(0, 20).every((q, k, a) => !k || q.w !== a[k - 1].w), '같은 단어가 바로 이어 나오지 않는다');
  }
  assert.deepEqual(mix('order', 5).map((q) => q.w), [0, 1, 2, 3, 4]);
  assert.equal(mix('star', 5)[0].w, 7);
  assert.equal(mix('random', 10, []).length, 0);
});

test('칠하기: 겹치면 바꾸고, 다른 종류는 겹치고, 같은 것을 다시 칠하면 벗긴다', () => {
  const text = 'The quick brown fox';
  const show = (marks) => pieces(text, marks, 'en0').filter((p) => p.styles.length).map((p) => `${p.text}:${p.styles.join('+')}`);
  let m = applyMark([], 'en0', text, 4, 15, 'hy');
  assert.deepEqual(show(m), ['quick brown:hy']);
  m = applyMark(m, 'en0', text, 10, 15, 'hg');
  assert.deepEqual(show(m), ['quick :hy', 'brown:hg']);
  m = applyMark(m, 'en0', text, 4, 9, 'cr');
  assert.deepEqual(show(m), ['quick:cr+hy', ' :hy', 'brown:hg']);
  assert.deepEqual(show(applyMark(m, 'en0', text, 10, 15, 'hg')), ['quick:cr+hy', ' :hy']);
  assert.deepEqual(show(applyMark(m, 'en0', text, 6, 12, null)), ['qu:cr+hy', 'own:hg']);
  assert.deepEqual(show(applyMark(applyMark([], 'en0', text, 0, 3, 'hy'), 'en0', text, 3, 9, 'hy')), ['The quick:hy']);
  assert.equal(pieces(text, m, 'en0').map((p) => p.text).join(''), text);
  assert.deepEqual(pieces(text, m, 'ex0').map((p) => p.styles), [[]]);
});

test('칠한 표시는 단어를 고쳐도 같은 글자를 따라간다', () => {
  const w = { word: 'run', senses: [{ n: 1, pos: '동', ko: '달리다' }], syn: [], ant: [], ex: [{ n: 0, en: 'I run home.', ko: '' }, { n: 0, en: 'They run a shop.', ko: '' }], derived: '', origin: '' };
  assert.equal(fieldsOf(w).en1, 'They run a shop.');
  const marks = [{ f: 'en1', s: 5, t: 'run', c: 'hy' }, { f: 'en0', s: 6, t: 'home', c: 'cr' }, { f: 'ko1', s: 0, t: '달리다', c: 'u' }];
  const next = { ...w, senses: [{ n: 1, pos: '동', ko: '빨리 달리다' }], ex: [{ n: 0, en: 'We run daily.', ko: '' }, w.ex[1]].toReversed() };
  assert.deepEqual(moveMarks(marks, w, next), [{ f: 'en0', s: 5, t: 'run', c: 'hy' }, { f: 'ko1', s: 3, t: '달리다', c: 'u' }]);
});

test('칠한 표시는 학습 기록, 북마크와 따로 합쳐진다', () => {
  const base = emptyWordProgress();
  const a = { ...base, marks: [{ f: 'word', s: 0, t: 'a', c: 'hy' }], marksAt: 5, at: 1 };
  const b = { ...base, s1: true, at: 9, star: true, starAt: 9 };
  for (const m of [mergeWord(a, b), mergeWord(b, a)]) assert.deepEqual([m.marks, m.s1, m.star], [a.marks, true, true]);
  assert.deepEqual(mergeWord(a, { ...base, marks: [], marksAt: 6 }).marks, []);
  assert.equal('marks' in mergeWord(b, base), false);
});

test('화면 스타일이 인쇄 종이에 번지지 않는다', () => {
  // 종이에 쓰는 이름을 화면 쪽에서 홀로 쓰면 인쇄한 모양까지 바뀐다. '.todo .syn'처럼 앞을 붙이면 괜찮다.
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const paper = ['syn', 'ant', 'cloze', 'rows', 'bank', 'key', 'letters', 'two', 'three', 'list', 'stack', 'rule', 'range', 'entry', 'full', 'long', 'xlong', 'wide', 'exam', 'measure', 'counts'];
  for (const name of paper) assert.doesNotMatch(css, new RegExp(`(^|[},])\\s*\\.${name}\\s*[,{]`, 'm'), name);
});

test('인쇄 제목: 이미 적혀 있는 범위는 다시 붙이지 않는다', () => {
  for (const [title, range] of [['Word Master Hyper Day3-4', 'Day 03-04'], ['Word Master Hyper Day3-4 시험', 'Day 03-04'], ['단어장DAY 3', 'Day 03'], ['DAY 03 ~ DAY 04', 'Day 3-4'], ['워드마스터 3-4', 'Day 03-04'], ['Day3, 5', 'Day 03, Day 05'], ['숙어 모음', '숙어']]) assert.ok(saysRange(title, range), `${title} / ${range}`);
  // 일부만 뽑았거나 숫자만 우연히 겹치면 범위를 적어야 한다.
  for (const [title, range] of [['Word Master Day3-4', 'Day 03'], ['Word Master Day3-4', 'Day 04'], ['Day 10', 'Day 1'], ['Day 1-5', 'Day 01-02'], ['9월 모의고사', 'Day 09'], ['단어장', 'Day 03'], ['Day3-4', '']]) assert.ok(!saysRange(title, range), `${title} / ${range}`);
});

test('인쇄 제목: Day가 적힌 곳만 떼어 낸다', () => {
  const rows = { 'Word Master Hyper Day3-4 시험': ['Word Master Hyper ', 'Day3-4', ' 시험'], 'DAY 03 ~ DAY 04': ['', 'DAY 03 ~ DAY 04', ''], '단어장DAY 3': ['단어장', 'DAY 3', ''], 'Day3, 5': ['', 'Day3, 5', ''], 'Friday 13': ['Friday 13'], '우리 반 단어': ['우리 반 단어'], 'Day3 100단어': ['', 'Day3', ' 100단어'] };
  for (const [title, want] of Object.entries(rows)) assert.deepEqual(splitRange(title), want);
  assert.deepEqual(splitRange('토플 Unit 2', ['Unit 1', 'Unit 2']), ['토플 ', 'Unit 2', '']);
});
