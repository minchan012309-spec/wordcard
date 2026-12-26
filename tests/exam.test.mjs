import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExam, wordBank, fitCounts } from '../js/exam.js';
import { sampleWords } from '../js/sample.js';

test('시험지: 없는 유의어·반의어는 내지 않고, 예문 빈칸에 답이 보이지 않는다', () => {
  for (let i = 0; i < 30; i++) {
    const exam = buildExam(sampleWords);
    const find = (w) => sampleWords.find((x) => x.word === w);
    assert.equal(exam.meaning.length, sampleWords.length);
    for (const side of ['syn', 'ant']) {
      assert.equal(exam[side].length, sampleWords.filter((w) => w[side].length).length);
      for (const q of exam[side]) {
        const from = find(q.word)[side].filter((r) => q.answers.includes(r.w));
        assert.ok(q.answers.length && new Set(from.map((r) => r.n)).size === 1, '한 가지 뜻의 것만 묻는다');
      }
    }
    for (const q of exam.cloze) {
      assert.ok(find(q.word).ex.some((e) => e.en === q.before + q.answer + q.after));
      assert.ok(!`${q.before}${q.after}`.toLowerCase().includes(q.word.toLowerCase()));
    }
    assert.deepEqual(wordBank(exam, 5).sort(), exam.cloze.slice(0, 5).map((c) => c.word).sort());
  }
});

test('한 장 맞추기: 들어가는 한 가장 많이, 요청보다 많지 않게', () => {
  const size = (c) => c.meaning * 2 + c.syn * 3 + c.ant * 3 + c.cloze * 8;
  const want = { meaning: 40, syn: 20, ant: 5, cloze: 20 };
  const fits = (c) => size(c) <= 200;
  const got = fitCounts(want, fits);
  assert.ok(fits(got) && size(got) > 192, JSON.stringify(got));
  for (const k of Object.keys(want)) assert.ok(got[k] <= want[k] && got[k] > 0);
  assert.equal(got.ant, 5, '몇 개 없는 영역은 줄이지 않는다');
  assert.ok(fits(fitCounts({ meaning: 100, syn: 100, ant: 100, cloze: 100 }, fits)));
  const tiny = (c) => size(c) <= 20;
  assert.ok(tiny(fitCounts(want, tiny)));
  assert.deepEqual(fitCounts({ meaning: 5, syn: 1, ant: 0, cloze: 1 }, fits), { meaning: 5, syn: 1, ant: 0, cloze: 1 });
});
