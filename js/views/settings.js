// 설정 창과 백업.
import { h, icon, popover, segment, prefs, setPref, sizeRows, voiceSelect, toast, refresh } from '../ui.js';
import * as store from '../store.js';

/** 오른쪽 위 설정 단추. extra는 그 화면에만 있는 설정 */
export const settingsButton = (extra) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': '설정', onclick: () => popover('설정', [h('h2', null, '설정'), extra?.(), themeRow(), sizeRows(), voiceSelect(), backupRow()]) }, icon('gear'));

const themeRow = () => h('div', { class: 'field' }, h('span', null, '화면 밝기'),
  segment('화면 밝기', prefs.theme, [['', '기기대로'], ['light', '밝게'], ['dark', '어둡게']], (v) => { setPref('theme', v); window.applyTheme(); dispatchEvent(new Event('themechange')); }));

const backupRow = () => {
  const file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: () => load(file.files[0]) });
  return h('div', { class: 'field' }, h('span', null, '백업'),
    h('div', { class: 'row even' }, h('button', { class: 'btn small plain', type: 'button', onclick: save }, '파일로 저장'),
      h('button', { class: 'btn small plain', type: 'button', onclick: () => file.click() }, '불러오기'), file));
};
function save() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(store.backup())], { type: 'application/json' }));
  const d = new Date();
  h('a', { href: url, download: `SSOK 백업 ${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function load(file) {
  if (!file) return;
  try {
    const n = store.restore(JSON.parse(await file.text()));
    toast(n ? `단어장 ${n}개를 되살렸어요.` : '백업에 있는 단어장이 모두 그대로 있어요.');
    document.querySelector('dialog.pop')?.close();
    refresh();
  } catch (err) {
    console.error(err);
    toast('SSOK 백업 파일이 아니에요.');
  }
}
