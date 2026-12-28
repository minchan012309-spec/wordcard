// 단어장 추가. 먼저 방법만 고르고, 표를 읽은 다음에 미리보기와 이름, 폴더를 보여 준다.
import { h, icon, pocket, topbar, go, toast, placeToast, refresh, segment, senseList, askName, popover, headword } from '../ui.js';
import { rise } from '../motion.js';
import * as store from '../store.js';
import { FIELDS, parseTable, detectColumns, buildWords, checkWords, chooseSheets, fillMissing } from '../importer.js';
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

/** place는 새 단어장을 넣을 폴더이거나, 단어를 더 넣을 단어장 */
export function importView(place = '') {
  const into = store.deck(place);
  const folderId = store.folder(place)?.id || '';
  let sheets = [];
  let name = today();
  const main = h('main', { class: 'page' });
  const file = h('input', { type: 'file', id: 'file', accept: '.xlsx,.csv,.tsv,.txt', hidden: true, onchange: () => openFile(file.files[0]) });
  const pickFile = () => file.click();

  // ── 1. 방법 고르기 ──
  function start() {
    placeToast(true);   // 앞에서 읽은 표의 '되돌리기'는 더 쓸 수 없다
    const way = (sign, title, about, run, cls = '') => h('button', { type: 'button', class: `way ${cls}`, onclick: run },
      icon(sign), h('span', null, h('b', null, title), h('small', null, about)), icon('next'));
    main.className = 'page import';
    main.replaceChildren(
      h('h2', null, into ? `'${into.name}'에 단어를 어떻게 넣을까요?` : '단어장을 어떻게 만들까요?'),
      h('button', { type: 'button', class: 'card drop pc-only', onclick: pickFile }, pocket(2),
        h('b', null, '엑셀 파일을 여기에 끌어다 놓으세요'), h('span', null, '눌러서 고르거나, 복사한 표를 바로 붙여넣어도 돼요')),
      h('div', { class: 'card ways' },
        way('sheet', '엑셀 파일 올리기', '.xlsx, .csv', pickFile, 'phone-only'),
        way('table', '표 붙여넣기', '엑셀에서 복사한 표, AI가 답한 표', pasteTable),
        way('image', '사진으로 만들기', 'AI 프롬프트와 사진으로 엑셀 받기', () => byPhoto()),
        way('edit', '직접 쓰기', '빈 단어장에 하나씩 쓰기', byHand)),
      h('div', { class: 'aids' },
        h('a', { class: 'btn', href: 'assets/wordcard-template.xlsx', download: '단어장 양식.xlsx' }, icon('save'), '엑셀 양식 받기'),
        h('button', { type: 'button', class: 'btn', onclick: async (e) => { if (!await copyPrompt(e.currentTarget)) byPhoto(true); } }, icon('copy'), 'AI 프롬프트 복사')));
    rise(main.querySelectorAll('.way'), { delay: 60 });
  }

  const wideDialog = (title, ...content) => { const box = popover(title, [h('h2', null, title), content]); box.classList.add('step'); return box; };

  function pasteTable() {
    const box = h('textarea', { id: 'paste', rows: '9', spellcheck: 'false', 'aria-label': '붙여넣을 표', placeholder: '여기에 붙여넣으세요', onpaste: () => setTimeout(read) });
    const note = h('p', { class: 'hint', role: 'status' }, "'abandon - 버리다'처럼 한 줄에 하나씩 쓴 목록도 읽어요.");
    const read = () => {
      if (!box.value.trim()) { box.focus(); return; }
      if (load([{ name: '붙여넣은 표', rows: parseTable(box.value) }], true)) dialog.close();
      else { note.textContent = '단어를 찾지 못했어요. 표의 제목 줄까지 함께 복사해 보세요.'; note.classList.add('warn'); }
    };
    const dialog = wideDialog('표 붙여넣기', box, note, h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn plain', onclick: () => dialog.close() }, '취소'), h('button', { type: 'button', class: 'btn primary', onclick: read }, '읽기')));
    box.focus();
  }

  /** 프롬프트를 복사하고 단추에 알린다. 복사가 막혀 있으면 false */
  async function copyPrompt(btn) {
    try { await navigator.clipboard.writeText(AI_PROMPT); } catch { return false; }
    const before = [...btn.childNodes];
    if (btn.dataset.done) return true;
    btn.dataset.done = '1';
    btn.replaceChildren(icon('check'), '복사했어요');
    setTimeout(() => { btn.replaceChildren(...before); delete btn.dataset.done; }, 2200);
    return true;
  }

  /** @param blocked 복사가 막혀 있어서, 프롬프트를 펼쳐 직접 복사하게 할지 */
  function byPhoto(blocked = false) {
    const text = h('textarea', { id: 'prompt-text', rows: '9', readonly: true, 'aria-label': 'AI 프롬프트' }, AI_PROMPT);
    const all = h('details', null, h('summary', null, '프롬프트 내용 보기'), text);
    const byHandCopy = () => {
      all.open = true;
      text.select();
      toast('자동 복사가 막혀 있어요. 선택된 글을 직접 복사해 주세요.');
    };
    const copy = async (e) => { if (!await copyPrompt(e.currentTarget)) byHandCopy(); };
    const then = (run) => () => { dialog.close(); run(); };
    const dialog = wideDialog('사진으로 만들기', h('ol', { class: 'how' },
      h('li', null, h('p', null, 'AI에게 시킬 말을 복사해요.'), h('button', { type: 'button', class: 'btn', onclick: copy }, icon('copy'), '프롬프트 복사')),
      h('li', null, h('p', null, 'ChatGPT, Gemini, Claude 같은 AI에 단어장 사진과 함께 붙여넣어요.')),
      h('li', null, h('p', null, 'AI가 만들어 준 엑셀 파일을 올려요. 표로 답했으면 복사해서 붙여넣어요.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: then(pickFile) }, icon('sheet'), '엑셀 파일 올리기'), h('button', { type: 'button', class: 'btn plain', onclick: then(pasteTable) }, icon('table'), '표 붙여넣기')))), all);
    if (blocked) byHandCopy();
  }

  async function byHand() {
    if (into) { go(`/d/${into.id}/edit/new`); return; }
    const title = await askName('단어장 이름', name, '만들기');
    if (title) go(`/d/${store.createDeck(title, [], folderId).id}/edit/new`);
  }

  // ── 2. 읽기 ──
  async function openFile(f) {
    if (!f) return;
    file.value = '';
    try {
      let found;
      if (/\.xlsx$/i.test(f.name)) {
        const { readExcel } = await import('../../vendor/excel.js');
        found = (await readExcel(await f.arrayBuffer())).map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map((c) => (c == null ? '' : String(c)))) }));
      } else if (/\.(csv|tsv|txt)$/i.test(f.name)) {
        found = [{ name: f.name, rows: parseTable(decode(await f.arrayBuffer())) }];
      } else {
        toast('.xlsx 또는 .csv 파일만 열 수 있어요. 예전 .xls 파일은 엑셀에서 .xlsx로 저장해 주세요.');
        return;
      }
      name = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 60);
      if (!load(found)) toast('파일이 비어 있어요.');
    } catch (err) {
      console.error(err);
      toast('파일을 읽지 못했어요. 엑셀에서 표를 복사해 붙여넣어 보세요.');
    }
  }

  /** 표에서 단어를 읽어 미리보기를 연다. 쓸 것이 없으면 false. strict면 단어가 하나도 없는 것도 쓸 것이 없다고 본다. */
  function load(found, strict = false) {
    const filled = found.map((s) => ({ ...s, rows: s.rows.filter((r) => r.some((c) => String(c ?? '').trim())) })).filter((s) => s.rows.length);
    let good = chooseSheets(filled);
    // 단어장으로 읽을 만한 시트가 없으면 첫 시트를 보여주고 열을 직접 고르게 한다.
    if (!good.length && filled.length) {
      const map = detectColumns(filled[0].rows);
      if (strict && !buildWords(filled[0].rows, map).words.length) return false;
      good = [{ ...filled[0], map, count: 0 }];
    }
    if (!good.length) return false;
    sheets = good;
    preview();
    return true;
  }

  // ── 3. 미리보기와 저장 ──
  function preview() {
    let at = 0;                     // 보고 있는 시트
    let words = [];
    let skipped = [];
    let total = 0;                  // 파일에서 읽은 단어 수. 빼기 전의 수다.
    let notes = new Map();          // 단어 → 확인할 점
    let only = false;               // 확인할 단어만 보는지
    let openColumns = false;
    const decks = store.decks();
    let target = into?.id || '';    // 있는 단어장에 넣을 때 그 id
    const nameInput = h('input', { type: 'text', value: name, maxlength: '60' });
    const folder = folderPicker(folderId);
    const side = h('aside', { class: 'card import-side' });
    const list = h('ol', { class: 'card words' });
    const bar = h('div', { class: 'view-bar' });
    const act = h('div', { class: 's-act phone-only' });
    const label = (text, el) => h('label', { class: 'field' }, h('span', null, text), el);
    /** 단어를 빼고, 되돌릴 수 있게 알린다. */
    function drop(some) {
      const before = words;
      const after = words = words.filter((w) => !some.includes(w));
      draw();
      toast(some.length > 1 ? `${some.length}단어를 뺐어요.` : `'${some[0].word}' 단어를 뺐어요.`, () => { if (words === after) { words = before; check(); } }, true);
    }
    const have = () => new Set((target && store.deck(target)?.words || []).map((w) => w.word.toLowerCase()));

    function read() {
      placeToast(true);
      const { rows, map } = sheets[at];
      ({ words, skipped } = buildWords(rows, map));
      total = words.length;
      fillMissing(words, sheets.flatMap((s, i) => (i === at ? [] : s.words || [])));
      check();
    }
    function check() {
      const already = have();
      const found = checkWords(words);
      notes = new Map(words.map((w, i) => [w, [already.has(w.word.toLowerCase()) && '이미 있는 단어', ...found[i]].filter(Boolean)]));
      draw();
    }

    function draw() {
      const { rows, map } = sheets[at];
      const readable = total > 0 && map.columns.includes('meaning') && map.columns.includes('word');
      const flagged = words.filter((w) => notes.get(w).length);
      const already = have();
      const again = words.filter((w) => already.has(w.word.toLowerCase()));
      if (!flagged.length) only = false;
      const firstRow = rows[map.header + 1] || [];
      const unknown = map.columns.filter((f, c) => !f && rows.slice(map.header + 1).some((r) => String(r[c] ?? '').trim())).length;
      const saveButton = (cls) => h('button', { class: `btn primary ${cls}`, type: 'button', disabled: !readable || !words.length, onclick: save }, target ? `${words.length || ''}단어 넣기` : '단어장 저장');
      act.replaceChildren(saveButton(''));
      side.replaceChildren(...[
        h('div', { class: 'read' }, h('h2', null, `${words.length}단어를 읽었어요`), h('button', { type: 'button', class: 'text-btn', onclick: start }, '다시 고르기')),
        sheets.length > 1 && label(at ? '시트' : `시트 ${sheets.length}개 중 가장 자세한 것`, h('select', { onchange: (e) => { at = Number(e.target.value); read(); } },
          sheets.map((s, i) => h('option', { value: String(i), selected: i === at }, `${s.name} (${s.count}단어)`)))),
        decks.length > 0 && segment('저장할 곳', target ? 'old' : 'new', [['new', '새 단어장'], ['old', '있는 단어장']], (v) => { target = v === 'old' ? into?.id || decks[0].id : ''; check(); }),
        ...(target ? [label('단어를 더 넣을 단어장', h('select', { onchange: (e) => { target = e.target.value; check(); } }, decks.map((d) => h('option', { value: d.id, selected: d.id === target }, d.name)))),
          again.length > 0 && h('div', { class: 'read' }, h('p', null, `이미 있는 단어 ${again.length}개`), h('button', { type: 'button', class: 'text-btn', onclick: () => drop(again) }, '모두 빼기'))]
          : [label('단어장 이름', nameInput), folder.el]),
        saveButton('pc-only'),
        !readable && h('p', { class: 'warn' }, '단어와 뜻이 어느 열인지 아래에서 골라 주세요.'),
        skipped.length > 0 && h('details', null, h('summary', null, `단어가 아닌 것 같아 뺀 줄 ${skipped.length}개`), h('ul', { class: 'skipped' }, skipped.map((s) => h('li', null, s)))),
        h('details', { open: openColumns || !readable || map.header < 0, ontoggle: (e) => { openColumns = e.target.open; } },
          h('summary', null, '열 확인', h('span', { class: 'hint' }, unknown ? `안 쓰는 열 ${unknown}개` : '')),
          h('div', { class: 'columns' }, map.columns.map((field, c) => h('label', null,
            h('span', { class: 'col-title' }, (map.header >= 0 && String(rows[map.header][c] ?? '').trim()) || `${c + 1}번째 열`),
            h('span', { class: 'col-sample' }, String(firstRow[c] ?? '')),
            h('select', { onchange: (e) => { map.columns[c] = e.target.value; openColumns = true; read(); } },
              h('option', { value: '' }, '사용 안 함'),
              FIELDS.map(([id, text]) => h('option', { value: id, selected: id === field }, text)))))))].flat().filter(Boolean));
      bar.replaceChildren(h('h2', null, '미리보기'),
        flagged.length > 0 ? segment('볼 단어', only ? 'check' : 'all', [['all', `전체 ${words.length}`], ['check', `확인할 단어 ${flagged.length}`]], (v) => { only = v === 'check'; drawList(); rise(list.children, { y: 12, step: 22 }); }) : '');
      drawList();
    }

    const groups = () => new Set(words.map((w) => w.group).filter(Boolean)).size;
    function drawList() {
      const many = groups() > 1;
      const shown = words.map((w, i) => [w, i + 1]).filter(([w]) => !only || notes.get(w).length);
      list.replaceChildren(...(shown.length ? shown.map(([w, no]) => h('li', null,
        h('span', { class: 'w-no' }, no),
        h('div', { class: 'w-word' }, headword(w.word), many && h('p', { class: 'w-meta' }, w.group),
          notes.get(w).length > 0 && h('p', { class: 'w-note' }, notes.get(w).join(', '))),
        h('div', { class: 'w-main' }, senseList(w)),
        h('div', { class: 'tools' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${w.word} 빼기`, title: '빼기', onclick: () => drop([w]) }, icon('cross')))))
        : [h('li', { class: 'none' }, target ? '새로 넣을 단어가 없어요.' : '읽은 단어가 없어요.')]));
    }

    function save() {
      const n = words.length;
      const old = target && store.deck(target);
      if (target && !old) { toast('다른 기기에서 이 단어장이 삭제됐어요. 새 단어장으로 저장해 주세요.'); target = ''; check(); return; }
      if (old) store.updateDeck(old.id, { words: [...old.words, ...store.freshWords(words)] });
      const d = old || store.createDeck(nameInput.value.trim() || today(), words, folder.value());
      toast(old ? `'${d.name}'에 ${n}단어를 넣었어요.` : `${n}단어를 저장했어요.`);
      go(`/d/${d.id}`);
    }

    main.className = 'page import read-in';
    main.replaceChildren(side, h('section', { class: 'deck-main' }, bar, list), act);
    read();
    scrollTo(0, 0);
    rise([side], { y: 20 });
    rise(list.children, { delay: 60 });
  }

  // 방법을 고르는 화면에서는 어디서든 붙여넣기만 해도 읽는다.
  const onPaste = (e) => {
    if (!main.isConnected) { removeEventListener('paste', onPaste); return; }
    if (!main.querySelector('.ways') || document.querySelector('dialog[open]')) return;
    const f = e.clipboardData?.files[0];
    const text = e.clipboardData?.getData('text/plain') || '';
    if (f) openFile(f);
    else if (text.trim() && !load([{ name: '붙여넣은 표', rows: parseTable(text) }], true)) toast('붙여넣은 글에서 단어를 찾지 못했어요.');
  };
  addEventListener('paste', onPaste);

  start();
  if (dropped) { const f = dropped; dropped = null; queueMicrotask(() => openFile(f)); }
  return h('div', null, topbar(into ? '단어 더 넣기' : '단어장 추가', into ? `/d/${into.id}` : folderId ? `/f/${folderId}` : '/'), main, file);
}

// 엑셀이 만든 한글 CSV는 UTF-8이 아니라 EUC-KR(CP949)인 경우가 많다.
function decode(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('euc-kr').decode(buffer); }
}
