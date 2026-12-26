import { h, topbar, ask, toast } from '../ui.js';
import * as store from '../store.js';
import { state, enabled, signIn, signOut, sync } from '../sync.js';
import { syncLabel } from './home.js';

const ERRORS = {
  'auth/popup-blocked': '로그인 창이 막혔어요. 브라우저에서 팝업을 허용해 주세요.',
  'auth/popup-closed-by-user': '로그인 창이 닫혔어요.',
  'auth/cancelled-popup-request': '로그인 창이 닫혔어요.',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
  'auth/unauthorized-domain': '이 주소가 Firebase의 승인된 도메인에 없어요. 설정 안내의 3번을 확인해 주세요.',
};

export function settingsView() {
  const { status, user, syncedAt, pending } = state();
  const login = async () => {
    try { await signIn(); } catch (err) { console.error(err); toast(ERRORS[err.code] || '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
  };
  const logout = async () => {
    if (!await ask('로그아웃하면 이 기기에 저장된 사본이 지워집니다. 서버의 단어장과 기록은 그대로 있고, 다시 로그인하면 돌아옵니다.', '로그아웃')) return;
    if (await signOut()) return;
    if (await ask('아직 서버에 올리지 못한 기록이 있어요. 지금 로그아웃하면 그 기록은 사라집니다.', '버리고 로그아웃', { danger: true })) await signOut(true);
  };
  return h('div', null, topbar('설정', '/'), h('main', { class: 'page settings' },
    h('section', { class: 'panel' }, h('h2', null, '폰과 PC 연동'),
      !enabled ? h('p', null, '아직 Firebase가 연결되지 않아 이 기기에만 저장됩니다.')
        : user ? [
          h('p', null, h('b', null, user.email || '로그인됨')),
          h('p', { class: 'hint' }, syncLabel(), syncedAt > 0 && `, 마지막 ${new Date(syncedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`, pending > 0 && `, 올릴 기록 ${pending}개`),
          h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => sync() }, '지금 동기화'), h('button', { class: 'btn', type: 'button', onclick: logout }, '로그아웃'))]
          : [h('p', null, '구글 계정으로 로그인하면 단어장, 폴더, 북마크, 학습 진도, 점수가 기기끼리 이어집니다. 지금 이 기기에 있는 단어장도 함께 올라갑니다.'),
            h('button', { class: 'btn primary', type: 'button', disabled: status === 'loading', onclick: login }, '구글로 로그인')]),
    h('section', { class: 'panel' }, h('h2', null, '저장된 내용'), h('p', null, `단어장 ${store.decks().length}개, 폴더 ${store.folders().length}개`),
      h('p', { class: 'hint' }, '단어장마다 관리 메뉴에서 엑셀로 내보내 백업할 수 있어요.'))));
}
settingsView.live = true;
