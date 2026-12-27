import { h, toast, placeToast, setKeys, setCorner } from './ui.js';
import { enter, quietly } from './motion.js';
import { watchKeyboard } from './keyboard.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { home } from './views/home.js';
import { importView, openDropped } from './views/import.js';
import { deckView, missing } from './views/deck.js';
import { editView } from './views/edit.js';
import { cardsView } from './views/cards.js';
import { learnView } from './views/learn.js';
import { testView } from './views/test.js';
import { printView } from './views/print.js';
import { accountButton, loginNeeded, loginView } from './views/account.js';
import { goal } from './scope.js';

const ROUTES = [
  [/^\/?$/, home],
  [/^\/f\/([\w-]+)$/, home],
  [/^\/import(?:\/([\w-]+))?$/, importView],
  [/^\/d\/([\w-]+)$/, deckView],
  [/^\/d\/([\w-]+)\/edit\/([\w-]+)$/, editView],
  [/^\/d\/([\w-]+)\/cards$/, cardsView],
  [/^\/d\/([\w-]+)\/learn\/([re]?[123])(?:\/(\d+|w))?$/, learnView],
  [/^\/d\/([\w-]+)\/test$/, testView],
  [/^\/d\/([\w-]+)\/print\/(book|exam)$/, printView],
];
const app = document.getElementById('app');
let current = null;
let shownPath = null;
let gated = false;   // 로그인 화면을 보여 주는 중인지
setCorner(accountButton);
watchKeyboard();

const root = document.documentElement;
/** 폰의 상태 표시줄을 화면 바탕색에 맞춘다. */
const paint = () => { document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor; };
addEventListener('themechange', paint);

// 주소가 길수록 깊은 화면이다. 폴더와 단어장은 목록 바로 아래로 본다.
const level = (path) => path.split('/').filter(Boolean).length;

function render() {
  const path = location.hash.slice(1);
  const [re, view] = ROUTES.find(([r]) => r.test(path)) || [null, missing];
  setKeys(null);
  globalThis.speechSynthesis?.cancel();
  const same = path === shownPath;
  const from = same && !gated ? 0 : shownPath !== null && level(path) < level(shownPath) ? -1 : 1;
  const y = scrollY;
  shownPath = path;
  gated = loginNeeded();
  current = gated ? loginView : view;
  root.classList.toggle('white', !!current.white);   // 공부하는 화면과 로그인 화면은 바탕이 희다
  paint();
  if (gated) { app.replaceChildren(loginView()); enter(app, from || 1); return; }
  if (view !== editView) goal.back = '';   // 단어를 고친 뒤 돌아갈 곳은 단어장 화면이 다시 정한다
  app.replaceChildren(view(...(re ? re.exec(path).slice(1).filter((x) => x !== undefined) : [])));
  scrollTo(0, same ? y : 0);
  placeToast(!same);
  enter(app, from);
}

// 다른 기기에서 온 내용은 목록 화면에만 바로 반영한다.
// 공부하는 중이나 제목을 고치는 중에는 화면을 바꾸지 않는다.
const busy = () => document.querySelector('dialog[open], .title-input');
let stale = false;
const renderIfLive = () => {
  if (!current?.live) return;
  stale = !!busy();
  if (!stale) quietly(render);
};
// 창이 떠 있는 동안 미뤄 둔 내용은 닫을 때 반영한다.
document.addEventListener('close', () => { if (stale) renderIfLive(); }, true);

addEventListener('hashchange', render);
store.onChange((type) => {
  if (type === 'remote') renderIfLive();
  if (type === 'error') toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.');
});
// 로그인하면 보려던 화면으로, 로그아웃하면 로그인 화면으로 바꾼다.
sync.onStatus(() => {
  if (!gated && !loginNeeded()) return;
  document.querySelector('dialog.account')?.close();
  render();
});

// 엑셀 파일을 어느 화면에든 끌어다 놓으면 가져오기로 연결한다.
const hasFile = (e) => e.dataTransfer?.types.includes('Files');
let depth = 0;
const hint = (on) => document.body.classList.toggle('dropping', on);
addEventListener('dragenter', (e) => { if (hasFile(e)) { depth++; hint(true); } });
addEventListener('dragleave', (e) => { if (hasFile(e) && --depth <= 0) { depth = 0; hint(false); } });
addEventListener('dragover', (e) => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  depth = 0;
  hint(false);
  if (e.dataTransfer.files.length > 1) toast('한 번에 하나씩 가져올 수 있어서 첫 번째 파일을 열었어요.');
  if (e.dataTransfer.files[0]) openDropped(e.dataTransfer.files[0]);
});

try {
  await sync.openLastStore();
  render();
  await sync.start();
} catch (err) {
  console.error(err);
  app.replaceChildren(h('main', { class: 'page' }, h('section', { class: 'welcome' }, h('h2', null, '저장소를 열지 못했어요'),
    h('p', null, '시크릿 모드이거나 저장 공간이 부족할 수 있어요. 일반 창에서 다시 열어 주세요.'))));
}
// 홈 화면에 추가해 앱처럼 열었을 때는 저장한 단어장을 브라우저가 임의로 지우지 않게 한다.
if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((err) => console.error(err));
