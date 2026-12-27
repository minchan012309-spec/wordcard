import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeWords, relationsOf, makeRelated, makeBlanks } from '../js/quiz.js';
import { shapeOf, reshape } from '../js/inflect.js';
import { usedIn, formIn, wordsFor, subjectsIn, learnPath, SUBJECTS } from '../js/course.js';
import { mergeWord, emptyWordProgress, same } from '../js/merge.js';

const word = (id, w, senses, syn = [], ant = [], ex = []) => ({
  id, word: w, senses: senses.map((ko, i) => ({ n: i + 1, pos: '형', ko })),
  syn: syn.map(([n, w]) => ({ n, w, note: '' })), ant: ant.map(([n, w]) => ({ n, w, note: '' })), ex: ex.map(([n, en]) => ({ n, en, ko: '' })),
});
const aggressive = word('a', 'aggressive', ['공격적인', '적극적인'], [[1, 'hostile'], [2, 'assertive'], [2, 'pushy']], [[2, 'passive']], [[1, 'He became aggressive.'], [2, 'Try harder next time.']]);
const loose = word('b', 'settle', ['정착하다', '해결하다'], [[0, 'reside'], [0, 'resolve']]);
const plain = word('c', 'bargain', ['흥정']);

test('유의어·반의어는 뜻마다 따로 묻고, 번호가 없는 것은 모아서 묻는다', () => {
  assert.deepEqual(relationsOf(aggressive).map((r) => [r.side, r.sense?.ko, r.words]), [
    ['syn', '공격적인', ['hostile']], ['syn', '적극적인', ['assertive', 'pushy']], ['ant', '적극적인', ['passive']]]);
  assert.deepEqual(relationsOf(loose).map((r) => [r.side, r.sense, r.words]), [['syn', null, ['reside', 'resolve']]]);
  assert.deepEqual(relationsOf(plain), []);
});

test('유의어·반의어 보기: 정답은 모두 넣고, 뜻이 통하는 단어는 오답으로 내지 않는다', () => {
  const pool = [aggressive, loose, plain,
    word('d', 'violent', ['폭력적인'], [[1, 'hostile'], [1, 'fierce']]),   // hostile이 겹치는 단어 가족
    ...['calm', 'vivid', 'brief', 'rigid', 'humble', 'eager', 'vast'].map((w, i) => word(`x${i}`, w, [`뜻${i}`]))];
  const [one, many, ant] = relationsOf(aggressive);
  for (let i = 0; i < 40; i++) {
    const a = makeRelated(aggressive, one, pool);
    assert.equal(a.length, 4);
    assert.deepEqual(a.filter((x) => x.right).map((x) => x.text), ['hostile']);
    assert.ok(a.some((x) => x.text === 'passive' && x.note === '반의어'), '반대쪽 단어를 하나 섞는다');
    // 다른 뜻의 유의어도, 유의어가 겹치는 단어의 가족도 오답으로 나오지 않는다
    assert.ok(a.every((x) => !['assertive', 'pushy', 'violent', 'fierce', 'aggressive'].includes(x.text)));
    const b = makeRelated(aggressive, many, pool);
    assert.equal(b.length, 6);
    assert.deepEqual(b.filter((x) => x.right).map((x) => x.text).sort(), ['assertive', 'pushy']);
    assert.ok(makeRelated(aggressive, ant, pool).filter((x) => x.note === '유의어').length === 1);
  }
});

test('유의어·반의어 쓰기 채점', () => {
  const words = ['quit', 'give up'];
  assert.ok(!gradeWords(words, 'quit').ok);
  assert.deepEqual(gradeWords(words, 'Quit').slots.map((s) => s.done), [true, false]);
  assert.ok(gradeWords(words, 'give up, quit').ok);
  assert.ok(gradeWords(words, 'give up quit').ok);
  assert.deepEqual(gradeWords(words, 'give, quit').wrong, ['give']);
  assert.ok(!gradeWords(words, 'quit, give up, stop').ok);
});

test('공부할 것: 유반의어나 예문이 없는 단어는 그 단계에서 빠진다', () => {
  const all = [aggressive, loose, plain];
  assert.deepEqual(subjectsIn(all), ['s', 'r', 'e']);
  assert.deepEqual(subjectsIn([plain]), ['s']);
  assert.deepEqual(wordsFor(all, 'r', 1).map((w) => w.id), ['a', 'b']);
  assert.equal(SUBJECTS.r.items(aggressive, 1).length, 1);   // 암기는 한 장에 모두 보여 준다
  assert.equal(SUBJECTS.r.items(aggressive, 2).length, 3);
  assert.equal(SUBJECTS.e.items(aggressive, 1).length, 1);
  assert.deepEqual(usedIn(aggressive).map((e) => e.n), [1]);   // 표제어가 없는 예문으로는 빈칸 문제를 내지 않는다
  assert.equal(SUBJECTS.e.items(aggressive, 2).length, 1);
  assert.deepEqual([learnPath('d', 's', 1), learnPath('d', 'r', 2, 3), learnPath('d', 'e', 3, 'w')], ['/d/d/learn/1', '/d/d/learn/r2/3', '/d/d/learn/e3/w']);
});

test('병합: 유반의어와 예문의 단계는 끝낸 것만 남기고, 예전 기록은 그대로 둔다', () => {
  const old = { ...emptyWordProgress(), s1: true, at: 5 };
  assert.ok(same(mergeWord(old, old), old));
  const later = { ...old, r1: true, r2: false, e3: true, at: 9 };
  for (const m of [mergeWord(old, later), mergeWord(later, old)]) assert.deepEqual([m.r1, 'r2' in m, m.e3, m.s1], [true, false, true, true]);
  assert.equal('r1' in mergeWord(later, { ...old, at: 10 }), false);   // 나중에 진도를 되돌린 쪽
});

test('예문 빈칸: 문장에 들어간 모양이 정답이고, 오답도 같은 모양이다', () => {
  const verb = (id, w, ko, en) => ({ id, word: w, senses: [{ n: 1, pos: '동', ko }], syn: [], ant: [], ex: en ? [{ n: 1, en, ko: '' }] : [] });
  const interpret = verb('i', 'interpret', '통역하다', 'Interpreted by a guide, the words made sense.');
  assert.equal(formIn(interpret, interpret.ex[0]), 'interpreted');   // 문장 첫머리의 대문자는 답에 남기지 않는다
  const pool = [interpret, verb('a', 'take', '잡다'), verb('b', 'stop', '멈추다'), verb('c', 'rely', '의지하다'), verb('d', 'decline', '감소하다'), { ...word('x', 'modest', ['겸손한']) }];
  for (let i = 0; i < 40; i++) {
    const got = makeBlanks(interpret, 'interpreted', '동', pool);
    assert.equal(got.length, 4);
    assert.deepEqual(got.filter((o) => o.right).map((o) => o.text), ['interpreted']);
    assert.ok(got.every((o) => ['interpreted', 'took', 'stopped', 'relied', 'declined'].includes(o.text)), got.map((o) => o.text).join());
  }
  const took = verb('t', 'take part in', '참가하다', 'They took part in the race.');
  assert.equal(formIn(took, took.ex[0]), 'took part in');
  assert.equal(shapeOf('take part in', 'took part in'), 'past');
});

test('단어 모양 바꾸기', () => {
  const rows = { past: 'occur occurred,visit visited,offer offered,stay stayed,submit submitted,equip equipped,hold held,look looked,develop developed,interpret interpreted,plan planned,prefer preferred', ing: 'lie lying,settle settling,see seeing,refer referring,abandon abandoning,cut cutting', s: 'reach reaches,rely relies,go goes,yield yields', ly: 'happy happily,gentle gently,basic basically,rapid rapidly', part: 'take taken,choose chosen,urge urged' };
  for (const [shape, list] of Object.entries(rows)) for (const [base, want] of list.split(',').map((x) => x.split(' '))) assert.equal(reshape(base, shape), want);
  assert.deepEqual([shapeOf('settle', 'settling'), shapeOf('choose', 'chosen'), shapeOf('interpret', 'interpret'), shapeOf('need', 'need')], ['ing', 'part', '', '']);
});
