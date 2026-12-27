import test from 'node:test';
import assert from 'node:assert/strict';
import { dayOf, studyDay, levelOf, isWrong, isDue, answered, weekOf, streakOf } from '../js/review.js';
import { emptyWordProgress, mergeWord, mergeProgress, same } from '../js/merge.js';

const at = (day, hour = 12) => new Date(2026, 9, day, hour).getTime();
const p = (o) => ({ ...emptyWordProgress(), ...o });

test('날짜는 새벽 4시에 바뀐다', () => {
  assert.equal(dayOf(at(6, 3)), dayOf(at(5, 23)));
  assert.equal(dayOf(at(6, 5)), dayOf(at(5, 23)) + 1);
});

test('복습: 제때 맞히면 간격이 길어지고, 틀리면 처음으로 돌아간다', () => {
  let w = p({ at: at(1) });
  assert.equal(levelOf(w), null);
  assert.ok(!isDue(w, at(20)));                         // 암기만 한 단어는 복습에 넣지 않는다
  w = { ...w, ...answered(w, true, true, at(1)) };
  assert.equal(w.lv, 1);
  assert.ok(!isDue(w, at(1, 22)) && isDue(w, at(2)));
  assert.deepEqual(answered(w, true, true, at(1, 20)), {});   // 같은 날 또 맞힌 것은 세지 않는다
  w = { ...w, ...answered(w, true, true, at(2)) };
  assert.equal(w.lv, 2);
  assert.ok(!isDue(w, at(4)) && isDue(w, at(5)));
  w = { ...w, ...answered(w, false, true, at(5)) };
  assert.deepEqual([w.lv, w.wrong], [0, 1]);
  assert.ok(isWrong(w) && !isDue(w, at(5, 22)) && isDue(w, at(6)));
  assert.deepEqual(answered(w, true, false, at(5)), {});      // 틀렸다가 이어서 맞힌 것은 아직 틀린 단어다
  w = { ...w, ...answered(w, true, true, at(5, 20)) };
  assert.ok(!isWrong(w) && w.wrong === 1);
});

test('예전 기록도 읽는다', () => {
  assert.equal(levelOf(p({ s1: true, at: at(1) })), null);
  assert.equal(levelOf(p({ s2: true, at: at(1) })), 1);
  assert.ok(isDue(p({ s2: true, at: at(1) }), at(2)));
  assert.ok(isWrong(p({ s2: true, wrong: 2, at: at(1) })));
  assert.equal(studyDay(p({ at: at(3) })), dayOf(at(3)));
  assert.equal(studyDay(p({})), null);
});

test('이번 주와 이어서 공부한 날', () => {
  const thu = dayOf(at(8));   // 2026년 10월 8일은 목요일
  const week = weekOf(thu);
  assert.equal(week[3], thu);
  assert.equal(week.length, 7);
  const days = new Map([[thu - 3, 1], [thu - 2, 4], [thu - 1, 2]]);
  assert.equal(streakOf(days, thu), 3);
  assert.equal(streakOf(days.set(thu, 1), thu), 4);
  assert.equal(streakOf(new Map(), thu), 0);
});

test('병합: 복습 단계와 날마다 공부한 수도 합치고, 예전 기록은 바뀐 것으로 보지 않는다', () => {
  const old = p({ s1: true, at: 5 });
  assert.ok(same(mergeWord(old, { ...old }), old));
  assert.deepEqual(mergeWord(p({ at: 5, lv: 2, lvAt: 5, day: 10 }), p({ at: 3, lv: 1, lvAt: 3 })).lv, 2);
  const a = { id: '_log', w: {}, tests: {}, days: { 10: 5, 11: 2 } };
  const b = { id: '_log', w: {}, tests: {}, days: { 11: 7 } };
  assert.deepEqual(mergeProgress(a, b).days, { 10: 5, 11: 7 });
  assert.ok(!('days' in mergeProgress({ id: 'x', w: {}, tests: {} }, { id: 'x', w: {}, tests: {} })));
});
