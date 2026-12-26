// 로그인 화면과 오른쪽 위 계정 버튼.
import { h, ask, toast, refresh, go } from '../ui.js';
import { state, enabled, remembered, onStatus, signIn, signOut, sync } from '../sync.js';

const ERRORS = {
  'auth/popup-blocked': '로그인 창이 막혔어요. 브라우저에서 팝업을 허용해 주세요.',
  'auth/popup-closed-by-user': '로그인 창이 닫혔어요.',
  'auth/cancelled-popup-request': '로그인 창이 닫혔어요.',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
  'auth/unauthorized-domain': 'Firebase의 승인된 도메인에 이 주소를 추가해 주세요.',
  'auth/configuration-not-found': 'Firebase에서 구글 로그인이 아직 켜지지 않았어요.',
  'auth/operation-not-allowed': 'Firebase에서 구글 로그인이 아직 켜지지 않았어요.',
};
const STATUS = {
  off: '이 기기에만 저장', loading: '연결 중', signedout: '로그인 안 됨',
  syncing: '동기화 중', synced: '동기화됨', offline: '오프라인', error: '동기화 오류',
};

// 로그인 없이 쓰기로 한 것은 앱을 닫을 때까지만 기억한다.
const GUEST = 'wordcard:guest';
/** 로그인 화면을 먼저 보여 줘야 하는지 */
export const loginNeeded = () => enabled && !remembered() && !sessionStorage.getItem(GUEST);

const loginButton = (before) => h('button', {
  class: 'btn primary wide', type: 'button', disabled: state().status === 'loading',
  onclick: async () => {
    before?.();
    try { await signIn(); } catch (err) { console.error(err); toast(ERRORS[err.code] || '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
  },
}, '구글로 로그인');

export const loginView = () => h('main', { class: 'login' },
  h('div', null,
    h('img', { src: 'icons/icon.svg', alt: '', width: '72', height: '72' }),
    h('h1', null, '워드카드'),
    h('p', null, '로그인하면 폰과 PC에서 같은 단어장으로 이어서 공부할 수 있어요.')),
  h('div', null, loginButton(),
    h('button', { class: 'text-btn', type: 'button', onclick: () => { sessionStorage.setItem(GUEST, '1'); refresh(); } }, '로그인 없이 쓰기')));

async function logout() {
  if (!await ask('로그아웃하면 이 기기에 저장된 사본이 지워집니다. 서버의 단어장과 기록은 그대로 있고, 다시 로그인하면 돌아옵니다.', '로그아웃')) return;
  sessionStorage.removeItem(GUEST);
  if (!await signOut()) {
    if (!await ask('아직 서버에 올리지 못한 기록이 있어요. 지금 로그아웃하면 그 기록은 사라집니다.', '버리고 로그아웃')) return;
    await signOut(true);
  }
  go('/');
}

const avatar = (user) => h('span', { class: 'avatar', 'aria-hidden': 'true' }, [...(user.displayName || user.email || '나')][0].toUpperCase());

function openAccount() {
  const box = h('div', { class: 'account-body' });
  const close = () => dialog.close();
  const draw = () => {
    const { status, user, syncedAt, pending } = state();
    box.replaceChildren(...(user ? [
      h('div', { class: 'who' }, avatar(user), h('div', null, h('b', null, user.displayName || user.email), user.displayName && h('p', { class: 'hint' }, user.email))),
      h('p', { class: 'hint', role: 'status' }, STATUS[status], syncedAt > 0 && `, 마지막 ${new Date(syncedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`, pending > 0 && `, 올릴 기록 ${pending}개`),
      h('div', { class: 'menu' },
        h('button', { type: 'button', onclick: () => sync() }, '지금 동기화'),
        h('button', { type: 'button', onclick: () => { close(); logout(); } }, '로그아웃')),
    ] : remembered() ? [h('p', null, status === 'loading' ? '계정에 연결하고 있어요.' : '지금은 계정에 연결할 수 없어요. 인터넷이 되면 자동으로 이어집니다.')]
      : [h('p', null, enabled ? '로그인하면 이 기기의 단어장이 계정에 올라가고 폰과 PC가 이어집니다.' : '아직 Firebase가 연결되지 않아 이 기기에만 저장됩니다.'), enabled && loginButton(close)].filter(Boolean)));
  };
  const stop = onStatus(draw);
  const dialog = h('dialog', { class: 'dialog account', 'aria-label': '계정', onclose: () => { stop(); dialog.remove(); }, onclick: (e) => { if (e.target === dialog) close(); } }, box);
  draw();
  document.body.append(dialog);
  dialog.showModal();
}

/** 상단 바 오른쪽 끝의 계정 버튼. 상태가 바뀌면 스스로 다시 그린다. */
export function accountButton() {
  const btn = h('button', { type: 'button', class: 'account-btn', onclick: openAccount });
  drawButton(btn);
  return btn;
}
function drawButton(btn) {
  const { status, user } = state();
  const guest = !user && !remembered();
  btn.dataset.status = status;
  btn.classList.toggle('guest', guest);
  btn.setAttribute('aria-label', guest ? '로그인' : `계정, ${STATUS[status]}`);
  btn.replaceChildren(guest ? '로그인' : avatar(user || {}));
}
onStatus(() => document.querySelectorAll('.account-btn').forEach(drawButton));
