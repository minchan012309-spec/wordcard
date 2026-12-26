import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSpelling, makeChoices, pickQuestions, LoopQueue } from '../js/quiz.js';
import { sections } from '../js/scope.js';
import { mergeDeck, mergeProgress, mergeWord, emptyWordProgress, same } from '../js/merge.js';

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
  const one = new LoopQueue([1]);
  one.fail();
  assert.equal(one.current, 1);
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

test('학습 구간: 10개씩, 자투리는 마지막 구간에 합친다', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const cut = (n, size) => sections(words(n), size).map((s) => [s.from, s.to]);
  assert.deepEqual(cut(47, 10), [[1, 10], [11, 20], [21, 30], [31, 40], [41, 47]]);
  assert.deepEqual(cut(23, 10), [[1, 10], [11, 23]]);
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
