import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTable, detectColumns, buildWords, checkWords, chooseSheets, fillMissing, headwordPattern, TEMPLATE_COLUMNS } from '../js/importer.js';
import { parseSenses, parseRelated, parseExamples, parseLevel, formatSenses, formatRelated, formatExamples, formatExamplesKo, briefMeaning, bySense } from '../js/word.js';
import { AI_PROMPT } from '../js/prompt.js';
import { readExcel } from '../vendor/excel.js';

const load = (text) => { const rows = parseTable(text); return buildWords(rows, detectColumns(rows)).words; };
const ko = (t, pos) => parseSenses(t, pos).map((s) => `${s.n}${s.pos}:${s.ko}`);
const names = (list) => list.map((r) => `${r.n}${r.w}${r.note ? `(${r.note})` : ''}`);

// 양식과 같은 형식의 한 줄. 모든 변형은 이 내용과 같아야 한다.
const FULL = [TEMPLATE_COLUMNS,
  ['Day 01', '★★★', 'decline', 'ⓥ 1 줄어들다, 감소하다\n2 (정중히) 거절하다',
    '[1] decrease, diminish\n[2] refuse, turn down', '[1] increase (증가하다)',
    '[1] The number of visitors declined last winter.\n[2] She politely declined our invitation. (Mina Park)',
    '[1] 지난겨울에 방문객 수가 줄었다.\n[2] 그녀는 우리의 초대를 정중히 거절했다.', '+ declining ⓐ 쇠퇴하는', '√ de <down>']];

function sameDecline(w) {
  assert.equal(w.word, 'decline');
  assert.deepEqual(w.senses.map((s) => s.pos + s.ko), ['동줄어들다, 감소하다', '동(정중히) 거절하다']);
  assert.deepEqual(names(w.syn), ['1decrease', '1diminish', '2refuse', '2turn down']);
  assert.deepEqual(names(w.ant), ['1increase(증가하다)']);
  assert.deepEqual(w.ex.map((e) => [e.n, e.en, e.ko]), [
    [1, 'The number of visitors declined last winter.', '지난겨울에 방문객 수가 줄었다.'],
    [2, 'She politely declined our invitation.', '그녀는 우리의 초대를 정중히 거절했다.']]);
}

test('기준 양식', () => {
  const { words: [w] } = buildWords(FULL, detectColumns(FULL));
  sameDecline(w);
  assert.deepEqual([w.group, w.level, w.ex[1].src], ['Day 01', 3, 'Mina Park']);
});

test('번호와 발음기호 열이 있어도 읽고, 저장은 하지 않는다', () => {
  const rows = FULL.map((r, i) => [r[0], ['번호', '0041'][i], ...r.slice(1, 3), ['발음기호', '[dikláin]'][i], ...r.slice(3)]);
  const map = detectColumns(rows);
  assert.ok(!map.columns.includes(''));
  const { words: [w] } = buildWords(rows, map);
  sameDecline(w);
  assert.ok(!('no' in w) && !('pron' in w));
});

test('양식 파일, 프롬프트, 가져오기의 열 이름이 서로 같다', async () => {
  const buf = readFileSync(new URL('../assets/wordcard-template.xlsx', import.meta.url));
  const sheets = (await readExcel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length))).map((s) => ({ name: s.sheet, rows: s.data }));
  assert.deepEqual(sheets[0].rows[0], TEMPLATE_COLUMNS);
  assert.ok(AI_PROMPT.includes(TEMPLATE_COLUMNS.join(' | ')));
  assert.ok(!detectColumns([TEMPLATE_COLUMNS, []]).columns.includes(''), '모든 열을 알아봐야 한다');
  assert.equal(chooseSheets(sheets).length, 0, '빈 양식의 작성 예시는 단어장으로 읽지 않는다');
  const example = sheets.find((s) => s.name === '작성 예시').rows;
  const { words } = buildWords(example, detectColumns(example));
  assert.equal(words.length, 2);
  assert.deepEqual(checkWords(words), [[], []]);
  assert.ok(words.every((w) => w.ant.length && w.ant.every((r) => r.note)), '예시의 반의어에는 모두 뜻이 있다');
});

test('AI가 다르게 만들어도 같은 결과: 영어 제목, 품사 따로, 1. 2. 번호', () => {
  sameDecline(load('No.\tWord\tPart of Speech\tMeaning\tSynonyms\tAntonyms\tExample Sentences\tTranslation\n1\tdecline\tverb\t"1. 줄어들다, 감소하다\n2. (정중히) 거절하다"\t"1. decrease, diminish\n2. refuse, turn down"\t1. increase 증가하다\t"1. The number of visitors declined last winter.\n2. She politely declined our invitation."\t"1. 지난겨울에 방문객 수가 줄었다.\n2. 그녀는 우리의 초대를 정중히 거절했다."')[0]);
});

test('AI가 다르게 만들어도 같은 결과: 마크다운 표, <br>, ① ②', () => {
  sameDecline(load('여기 표입니다.\n\n| 영단어 | 품사/뜻 | 유반의어 | 예문 | 예문 해석 |\n|:--|---|---|---|---|\n| **decline** | (동) ① 줄어들다, 감소하다 ② (정중히) 거절하다 | ① = decrease, diminish ↔ increase(증가하다)<br>② = refuse, turn down | ① The number of visitors declined last winter.<br>② She politely declined our invitation. | ① 지난겨울에 방문객 수가 줄었다.<br>② 그녀는 우리의 초대를 정중히 거절했다. |\n\n총 1단어입니다.')[0]);
});

test('AI가 다르게 만들어도 같은 결과: 뜻마다 한 줄 (단어 반복 또는 빈칸)', () => {
  for (const again of ['decline', '']) {
    sameDecline(load(`단어\t의미\t품사\t뜻\t동의어\t반대말\t영어 예문\t우리말 해석\ndecline\t1\tv.\t줄어들다, 감소하다\tdecrease, diminish\tincrease(증가하다)\tThe number of visitors declined last winter.\t지난겨울에 방문객 수가 줄었다.\n${again}\t2\tv.\t(정중히) 거절하다\trefuse, turn down\t\tShe politely declined our invitation.\t그녀는 우리의 초대를 정중히 거절했다.`)[0]);
  }
});

test('AI가 다르게 만들어도 같은 결과: 예문1·해석1·예문2·해석2 열', () => {
  sameDecline(load('Vocabulary\tKorean Meaning\tSynonym\tAntonym\tExample 1\tExample 1 (Korean)\tExample 2\tExample 2 (Korean)\ndecline\tv. 1) 줄어들다, 감소하다 2) (정중히) 거절하다\t[1] decrease, diminish [2] refuse, turn down\t[1] increase (증가하다)\t[1] The number of visitors declined last winter.\t[1] 지난겨울에 방문객 수가 줄었다.\t[2] She politely declined our invitation.\t[2] 그녀는 우리의 초대를 정중히 거절했다.')[0]);
});

test('제목 줄 위 안내 글, 중간의 Day 줄, 반복된 제목 줄, 합계 줄', () => {
  const rows = parseTable('워드 단어장 정리본\n\n단어\t뜻\nDay 03\t\nbrave\t용감한\n단어\t뜻\nDay 04\t\ncalm\t차분한\n합계\t2개');
  const { words, skipped } = buildWords(rows, detectColumns(rows));
  assert.deepEqual(words.map((w) => [w.group, w.word]), [['Day 03', 'brave'], ['Day 04', 'calm']]);
  assert.deepEqual(skipped, ['합계 2개']);
});

test('제목 줄이 없으면 내용으로 추측한다', () => {
  const { header, columns } = detectColumns(parseTable(
    '1\tbrave\t형용사\t용감한\tcourageous\tcowardly\tShe was very brave that day.\t그녀는 그날 아주 용감했다.\n2\tcalm\t형용사\t차분한\tpeaceful\tnervous\tPlease stay calm and sit down.\t침착하게 앉아 주세요.'));
  assert.equal(header, -1);
  assert.deepEqual(columns, ['no', 'word', 'pos', 'meaning', 'syn', 'ant', 'ex', 'exKo']);
});

test('CSV, 단순 목록, 단어 칸의 발음기호', () => {
  const [big] = load('word,meaning,synonym\nbig,"큰, 커다란","large, huge"');
  assert.equal(big.senses[0].ko, '큰, 커다란');
  assert.deepEqual(names(big.syn), ['0large', '0huge']);
  assert.deepEqual(load('1. abandon - 버리다, 포기하다\n2. give up: 그만두다').map((w) => [w.word, w.senses[0].ko]),
    [['abandon', '버리다, 포기하다'], ['give up', '그만두다']]);
  const [v] = load('단어\t뜻\nvital [váitl]\t필수적인');
  assert.equal(v.word, 'vital');
});

test('따옴표로 시작하는 예문을 엑셀 따옴표로 착각하지 않는다', () => {
  const words = load('단어\t뜻\t예문\ngo\t가다\t"Go," he said.\nstop\t멈추다\tStop it.');
  assert.equal(words.length, 2);
  assert.equal(words[0].ex[0].en, '"Go," he said.');
});

test('시트가 여러 개: 겹치면 가장 자세한 것 하나, Day별로 나뉘면 이어 붙인다', () => {
  const small = { name: '유의어', rows: [['단어', '뜻'], ['decline', '감소']] };
  assert.equal(chooseSheets([small, { name: '전체', rows: FULL }])[0].name, '전체');
  const days = ['Day 01', 'Day 02'].map((name, i) => ({ name, rows: [['단어', '뜻'], [['brave', '용감한'], ['calm', '차분한']][i]] }));
  const [best] = chooseSheets(days);
  assert.equal(best.count, 2);
  assert.deepEqual(buildWords(best.rows, best.map).words.map((w) => w.group), ['Day 01', 'Day 02']);
});

test('품사와 뜻', () => {
  assert.deepEqual(ko('ⓝ 1 치기, 타격\n2 뇌졸중\nⓥ 3 쓰다듬다; (공을) 치다'), ['1명:치기, 타격', '2명:뇌졸중', '3동:쓰다듬다; (공을) 치다']);
  assert.deepEqual(ko('ⓥ 유래하다; 추론하다 (from)'), ['1동:유래하다; 추론하다 (from)']);
  assert.deepEqual(ko('n. 결심 v. 해결하다'), ['1명:결심', '2동:해결하다']);
  assert.deepEqual(ko('ⓝ 피로 / ⓥ 피로하게 하다'), ['1명:피로', '2동:피로하게 하다']);
  assert.deepEqual(ko('ad 사실상, 거의'), ['1부:사실상, 거의']);
  assert.deepEqual(ko('달리다\n운영하다', '동사'), ['1동:달리다', '2동:운영하다']);
  assert.deepEqual(ko('내용물\n만족하는', '명사, 형용사'), ['1명:내용물', '2형:만족하는']);
  assert.deepEqual(ko('명사 1 변화 2 거스름돈 동사 3 바꾸다').slice(0, 2), ['1명:변화', '2명:거스름돈 동사']);
  assert.deepEqual(ko('부피가 큰'), ['1:부피가 큰']);
  assert.deepEqual(ko('3 인칭의'), ['3:인칭의'].map((s) => s));
});

test('유의어·반의어: 섞인 칸, 괄호 속 쉼표, 없음 표시', () => {
  const want = { syn: ['0desert', '0give up'], ant: ['0keep'] };
  for (const t of ['유: desert, give up / 반: keep', '= desert, give up ↔ keep', '(유) desert, give up (반) keep',
    '유의어: desert, give up\n반의어: keep', 'syn. desert, give up ant. keep', '[유] desert, give up [반] keep']) {
    const r = parseRelated(t);
    assert.deepEqual({ syn: names(r.syn), ant: names(r.ant) }, want, t);
  }
  assert.deepEqual(names(parseRelated('vacant, ant').syn), ['0vacant', '0ant']);
  assert.deepEqual(names(parseRelated('synthesis (종합, 통합, 합성)', 'ant').ant), ['0synthesis(종합, 통합, 합성)']);
  assert.deepEqual(names(parseRelated('passive 수동적인, 소극적인', 'ant').ant), ['0passive(수동적인, 소극적인)']);
  for (const t of ['-', '없음', 'N/A', '', null]) assert.deepEqual(parseRelated(t), { syn: [], ant: [] });
});

test('예문: 개수가 달라도 번호로 짝짓고, 끊긴 줄은 잇는다', () => {
  assert.deepEqual(parseExamples('[1] I run.\n[2] She runs a cafe.', '[2] 그녀는 카페를 운영한다.').map((e) => e.ko), ['', '그녀는 카페를 운영한다.']);
  assert.deepEqual(parseExamples('We walked along the river\nand talked.', '우리는 강을 따라 걸으며 이야기했다.').map((e) => e.en), ['We walked along the river and talked.']);
  assert.deepEqual(parseExamples('I run.\n나는 달린다.', '').map((e) => [e.en, e.ko]), [['I run.', '나는 달린다.']]);
  assert.equal(parseExamples('He left (again).', '')[0].src, '');
});

test('유의어·반의어를 한 줄에 하나씩 적은 표', () => {
  const REL = [['Day', '번호', '기준 단어', '출처 구분', '의미/문맥', '관계', '관련 단어', '뜻 및 비고'],
    ['Day 01', '1', 'decline', '표제어 의미', '1번 뜻 (ⓥ)', '유의어', 'decrease', '양이 적어지다'],
    ['Day 01', '1', 'decline', '표제어 의미', '1번 뜻 (ⓥ)', '반의어', 'increase', '양이 적어지다'],
    ['Day 01', '1', 'decline', '표제어 의미', '2번 뜻 (ⓥ)', '유의어', 'refuse', '받지 않겠다고 하다'],
    ['Day 01', '1', 'decline', '표제어 의미', '2번 뜻 (ⓥ)', '반의어', 'accept', '받아들이다 (반의)'],
    ['Day 01', '1', 'declining', '파생어', '줄어드는', '유의어', 'falling', 'declining의 유의어'],
    ['Day 01', '1', 'declining', '파생어', '줄어드는', '반의어', 'rising', '올라가는 (declining의 반의어)'],
    ['Day 01', '1', 'decline', '비교/참고(cf.)', '-', '비교어(cf.)', 'incline', '기울다'],
    ['Day 01', '2', 'harbor', '비교/참고(cf.)', '-', '비교어(cf.)', 'port', '항구 도시']];
  const map = detectColumns(REL);
  assert.deepEqual(map.columns, ['group', 'no', 'word', '', 'meaning', 'relKind', 'relWord', 'meaning']);
  const { words } = buildWords(REL, map);
  assert.deepEqual(words.map((w) => w.word), ['decline', 'declining', 'harbor']);
  const [a, b, c] = words;
  assert.deepEqual(a.senses, [{ n: 1, pos: '동', ko: '양이 적어지다' }, { n: 2, pos: '동', ko: '받지 않겠다고 하다' }]);
  assert.deepEqual([names(a.syn), names(a.ant), a.derived], [['1decrease', '2refuse'], ['1increase', '2accept(받아들이다)'], 'cf. incline 기울다']);
  assert.deepEqual([b.senses.map((s) => s.ko), names(b.syn), names(b.ant)], [['줄어드는'], ['1falling'], ['1rising(올라가는)']]);
  assert.deepEqual(c.senses, []);

  // 단어장 시트가 있으면 그쪽을 먼저 고르고, 빠진 뜻은 그 시트에서 채운다.
  const BOOK = [['단어', '뜻', '반의어'], ['decline', 'ⓥ 줄어들다', 'increase (늘어나다)'], ['harbor', 'ⓝ 항구', '']];
  const sheets = chooseSheets([{ name: '관계', rows: REL }, { name: '단어장', rows: BOOK }]);
  assert.deepEqual(sheets.map((s) => s.name), ['단어장', '관계']);
  fillMissing(words, sheets[0].words);
  assert.deepEqual([names(a.ant), c.senses.map((s) => s.ko)], [['1increase(늘어나다)', '2accept(받아들이다)'], ['항구']]);
});

test('중요도', () => assert.deepEqual(['★★☆', '⭐', '3', '상', ''].map(parseLevel), [2, 1, 3, 3, 0]));

test('내보낸 글자를 다시 읽으면 똑같다', () => {
  for (const [w] of [buildWords(FULL, detectColumns(FULL)).words, load('단어\t뜻\t유의어\t예문\t해석\nfragile\tⓐ 깨지기 쉬운\tdelicate\tIt is fragile.\t그것은 깨지기 쉽다.')]) {
    assert.deepEqual(parseSenses(formatSenses(w)), w.senses);
    assert.deepEqual(parseRelated(formatRelated(w, 'syn')).syn, w.syn);
    assert.deepEqual(parseRelated(formatRelated(w, 'ant'), 'ant').ant, w.ant);
    assert.deepEqual(parseExamples(formatExamples(w), formatExamplesKo(w)), w.ex);
  }
});

test('짧은 뜻과 뜻별 묶기', () => {
  const { words: [w] } = buildWords(FULL, detectColumns(FULL));
  assert.equal(briefMeaning(w), '줄어들다, 감소하다 / (정중히) 거절하다');
  assert.deepEqual(bySense(w).senses[1].syn.map((s) => s.w), ['refuse', 'turn down']);
  assert.deepEqual(bySense(w).loose, { syn: [], ant: [], ex: [] });
});

test('예문에서 변화형 단어를 찾고, 확인할 점을 알려 준다', () => {
  for (const [w, s] of [['abandon', 'They abandoned it.'], ['make', 'He is making it.'], ['carry', 'She carried it.'],
    ['stop', 'It stopped.'], ['give up', 'He gives up.'], ['look forward to ~', 'I look forward to it.']]) {
    assert.match(s, headwordPattern(w), w);
  }
  assert.doesNotMatch('The category is new.', headwordPattern('cat'));
  assert.deepEqual(checkWords(load('단어\t뜻\t예문\t해석\ncat\t\tA dog ran.\t개가 달렸다.\ndog\t개\ncat\t고양이')),
    [['뜻 없음', '예문에서 단어를 못 찾음'], [], ['중복된 단어']]);
});
