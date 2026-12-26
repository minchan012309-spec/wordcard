import { h, topbar, go, toast, refresh } from '../ui.js';
import * as store from '../store.js';
import { FIELDS, parseTable, detectColumns, buildWords, checkWords, chooseSheets, fillMissing } from '../importer.js';
import { formatSenses, formatRelated } from '../word.js';
import { AI_PROMPT } from '../prompt.js';
import { folderPicker } from './manage.js';

// 다른 화면에 끌어다 놓은 파일은 여기 맡겨 두고 가져오기 화면으로 온다.
let dropped = null;
export function openDropped(file) {
  dropped = file;
  if (location.hash.startsWith('#/import')) refresh();
  else go(location.hash.startsWith('#/f/') ? `/import/${location.hash.slice(4)}` : '/import');
}

const today = () => {
  const d = new Date();
  return `${d.getMonth() + 1}월 ${d.getDate()}일 단어`;
};

export function importView(folderId = '') {
  let sheets = [];
  let rows = [];
  let map = { header: -1, columns: [] };
  const name = h('input', { type: 'text', value: today(), maxlength: '60' });
  const folder = folderPicker(folderId);
  const waiting = () => h('p', { class: 'waiting' }, '파일을 올리면 읽은 단어가 여기에 나와요.');
  const result = h('div', { class: 'result', 'aria-live': 'polite' }, waiting());
  const paste = h('textarea', {
    id: 'paste', rows: '5', spellcheck: 'false',
    placeholder: '엑셀에서 복사한 표나 AI가 답한 표를 붙여넣으세요.',
    oninput: () => load([{ name: '붙여넣은 표', rows: parseTable(paste.value) }]),
  });
  const file = h('input', { type: 'file', id: 'file', accept: '.xlsx,.csv,.tsv,.txt', onchange: () => openFile(file.files[0]) });
  const drop = h('label', { class: 'drop', for: 'file' },
    h('b', null, '엑셀 파일을 끌어다 놓거나 눌러서 고르기'), h('span', null, '.xlsx 또는 .csv'), file);

  async function openFile(f) {
    if (!f) return;
    file.value = '';
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const { readExcel } = await import('../../vendor/excel.js');
        load((await readExcel(await f.arrayBuffer())).map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map((c) => (c == null ? '' : String(c)))) })));
      } else if (/\.(csv|tsv|txt)$/i.test(f.name)) {
        load([{ name: f.name, rows: parseTable(decode(await f.arrayBuffer())) }]);
      } else {
        toast('.xlsx 또는 .csv 파일만 열 수 있어요. 예전 .xls 파일은 엑셀에서 .xlsx로 저장해 주세요.');
        return;
      }
      paste.value = '';
      name.value = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 60);
    } catch (err) {
      console.error(err);
      toast('파일을 읽지 못했어요. 엑셀에서 표를 복사해 붙여넣어 보세요.');
    }
  }

  function load(found) {
    const filled = found.map((s) => ({ ...s, rows: s.rows.filter((r) => r.some((c) => String(c ?? '').trim())) })).filter((s) => s.rows.length);
    sheets = chooseSheets(filled);
    // 단어장으로 읽을 만한 시트가 없으면 첫 시트를 보여주고 열을 직접 고르게 한다.
    if (!sheets.length && filled.length) sheets = [{ ...filled[0], map: detectColumns(filled[0].rows), count: 0 }];
    if (!sheets.length) { result.replaceChildren(waiting()); return; }
    pick(0);
  }

  function pick(i) {
    ({ rows, map } = sheets[i]);
    draw(i);
  }

  function draw(active) {
    const { words, skipped } = buildWords(rows, map);
    fillMissing(words, sheets.flatMap((s, i) => (i === active ? [] : s.words || [])));
    const notes = checkWords(words);
    const flagged = notes.filter((n) => n.length).length;
    const ready = words.length > 0 && map.columns.includes('meaning') && map.columns.includes('word');
    const firstRow = rows[map.header + 1] || [];
    const unknown = map.columns.filter((f, c) => !f && rows.slice(map.header + 1).some((r) => String(r[c] ?? '').trim())).length;
    const columns = h('details', { class: 'panel', open: !ready || map.header < 0 },
      h('summary', null, '열 확인', h('span', { class: 'hint' }, unknown ? `쓰지 않는 열 ${unknown}개` : '모든 열을 알아봤어요')),
      h('div', { class: 'columns' }, map.columns.map((field, c) => h('label', null,
        h('span', { class: 'col-title' }, (map.header >= 0 && String(rows[map.header][c] ?? '').trim()) || `${c + 1}번째 열`),
        h('select', { onchange: (e) => { map.columns[c] = e.target.value; draw(active); result.querySelector('details').open = true; } },
          h('option', { value: '' }, '사용 안 함'),
          FIELDS.map(([id, label]) => h('option', { value: id, selected: id === field }, label))),
        h('span', { class: 'col-sample' }, String(firstRow[c] ?? ''))))));
    result.replaceChildren(
      sheets.length > 1 ? h('label', { class: 'field' }, h('span', null, active ? '직접 고른 시트예요. 맨 위에 있는 시트가 가장 자세해요' : `시트 ${sheets.length}개 중에서 가장 자세한 것을 골랐어요`),
        h('select', { onchange: (e) => pick(Number(e.target.value)) },
          sheets.map((s, i) => h('option', { value: String(i), selected: i === active }, `${s.name} (${s.count}단어)`)))) : '',
      h('section', { class: 'panel' },
        h('div', { class: 'row between' }, h('h2', null, `${words.length}단어를 읽었어요`),
          h('button', { class: 'btn primary', type: 'button', disabled: !ready, onclick: () => save(words) }, '단어장 저장')),
        !ready && h('p', { class: 'warn' }, '아래 열 확인에서 단어와 뜻이 어느 열인지 골라 주세요.'),
        flagged > 0 && h('p', { class: 'hint' }, `확인하면 좋은 단어가 ${flagged}개 있어요. 그대로 저장해도 되고, 저장한 뒤 고칠 수도 있어요.`),
        skipped.length > 0 && h('p', { class: 'hint' }, `단어가 아닌 것 같아 뺀 줄 ${skipped.length}개: ${skipped.slice(0, 3).join(' / ')}`),
        h('div', { class: 'table-wrap' }, h('table', null,
          h('thead', null, h('tr', null, ['단어', '뜻', '유의어', '반의어', '예문과 해석', '확인할 점'].map((t) => h('th', null, t)))),
          h('tbody', null, words.map((w, i) => h('tr', null,
            h('td', { class: 'en' }, w.word), h('td', { class: 'pre' }, formatSenses(w)),
            h('td', { class: 'pre' }, formatRelated(w, 'syn')), h('td', { class: 'pre' }, formatRelated(w, 'ant')),
            h('td', { class: 'wide' }, w.ex.map((e) => h('p', null, e.en, e.ko && h('small', null, e.ko)))),
            h('td', { class: 'warn' }, notes[i].join(', ')))))))),
      columns);
  }

  function save(words) {
    const d = store.createDeck(name.value.trim() || today(), words, folder.value());
    toast(`${words.length}단어를 저장했어요.`);
    go(`/d/${d.id}`);
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(AI_PROMPT);
      toast('프롬프트를 복사했어요. AI에 사진과 함께 붙여넣으세요.');
    } catch {
      const box = document.getElementById('prompt-text');
      box.closest('details').open = true;
      box.select();
      toast('자동 복사가 막혀 있어요. 선택된 글을 직접 복사해 주세요.');
    }
  }

  if (dropped) { const f = dropped; dropped = null; queueMicrotask(() => openFile(f)); }

  return h('div', null, topbar('단어장 추가', folderId ? `/f/${folderId}` : '/'),
    h('main', { class: 'page import' }, h('div', { class: 'import-side' },
      h('section', { class: 'ai-help' },
        h('h2', null, '사진만 있다면 AI에게 맡기세요'),
        h('p', null, '프롬프트를 복사해 단어장 사진과 함께 ChatGPT, Gemini, Claude 등에 붙여넣고, 받은 엑셀 파일을 아래에 올리면 됩니다.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: copyPrompt }, '프롬프트 복사'),
          h('a', { class: 'btn', href: 'assets/wordcard-template.xlsx', download: '단어장 양식.xlsx' }, '빈 엑셀 양식 받기')),
        h('details', null, h('summary', null, '프롬프트 내용 보기'),
          h('textarea', { id: 'prompt-text', rows: '14', readonly: true, 'aria-label': 'AI 프롬프트' }, AI_PROMPT))),
      drop, h('label', { class: 'field' }, h('span', null, '또는 붙여넣기'), paste),
      h('div', { class: 'pair' }, h('label', { class: 'field' }, h('span', null, '단어장 이름'), name), folder.el)),
      result));
}

// 엑셀이 만든 한글 CSV는 UTF-8이 아니라 EUC-KR(CP949)인 경우가 많다.
function decode(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('euc-kr').decode(buffer); }
}
