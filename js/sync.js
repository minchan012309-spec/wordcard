// 구글 로그인과 Firestore 연동.
// 기기 저장소가 원본이고, 여기서는 바뀐 문서를 합쳐 올리고 새 문서를 받아 합치기만 한다.
import { firebaseConfig } from './firebase-config.js';
import { mergers, KINDS, same } from './merge.js';
import * as store from './store.js';

const LAST_USER = 'wordcard:uid';
const PUSH_DELAY = 3000;
const POLL_EVERY = 120000;
const OVERLAP = 60000;       // 받아올 때 조금 겹쳐 읽어 빠뜨리지 않는다. 합치기라 중복은 괜찮다.

// 로컬 개발에서만: localStorage 'wordcard:emulator'에 테스트 계정 JSON을 넣으면 에뮬레이터에 붙는다.
const testUser = ['127.0.0.1', 'localhost'].includes(location.hostname)
  ? localStorage.getItem('wordcard:emulator') : null;
const config = testUser ? { apiKey: 'demo', projectId: 'demo-wordcard' } : firebaseConfig;

export const enabled = !!config;

let fb, auth, fs;
let user = null;
let status = enabled ? 'loading' : 'off';   // off | loading | signedout | syncing | synced | offline | error
let timer = 0;
let running = null;
let again = false;
let syncedAt = 0;
const listeners = new Set();

/** 이 기기에 로그인해 둔 계정이 있는지. 인터넷이 없어 확인하지 못했을 때도 참이다. */
export const remembered = () => !!user || !!localStorage.getItem(LAST_USER);
export const state = () => ({ status, user, syncedAt, pending: store.dirtyKeys().length });
export const onStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function setStatus(next) { status = next; listeners.forEach((fn) => fn()); }

/** 지난번에 로그인한 계정의 저장소를 바로 연다. 인터넷이 없어도 이어서 공부할 수 있다. */
export async function openLastStore() {
  await store.open((enabled && localStorage.getItem(LAST_USER)) || undefined);
}

export async function start() {
  if (!enabled) return;
  try {
    fb = await import('../vendor/firebase.js');
    const app = fb.initializeApp(config);
    auth = fb.getAuth(app);
    auth.languageCode = 'ko';
    fs = fb.getFirestore(app);
    if (testUser) {
      fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fb.connectFirestoreEmulator(fs, '127.0.0.1', 8085);
    }
  } catch (err) {
    console.error(err);
    setStatus('error');
    return;
  }
  fb.onAuthStateChanged(auth, (next) => { onUser(next).catch(fail); });
  store.onChange((type) => { if (type === 'local' && user) schedule(PUSH_DELAY); });
  addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => sync());   // 떠날 때 올리고, 돌아올 때 받는다
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, POLL_EVERY);
}

async function onUser(next) {
  user = next;
  if (!next) {
    // 다른 탭에서 로그아웃했거나 로그인이 만료된 경우
    localStorage.removeItem(LAST_USER);
    if (store.currentOwner() !== 'guest') { await store.open(); store.notifyRemote(); }
    setStatus('signedout');
    return;
  }
  localStorage.setItem(LAST_USER, next.uid);
  if (store.currentOwner() !== next.uid) {
    await store.adoptGuest(next.uid);
    store.notifyRemote();
  }
  await sync();
}

export async function signIn() {
  if (testUser) {
    await fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(testUser));
    return;
  }
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await fb.signInWithPopup(auth, provider);
}

/** 올리지 못한 기록이 있으면 지우지 않고 false를 돌려준다. force면 버리고 로그아웃한다. */
export async function signOut(force = false) {
  const account = user.uid;
  if (!force) {
    await sync();
    if (store.dirtyKeys().length) return false;
  }
  clearTimeout(timer);
  await running;
  user = null;
  localStorage.removeItem(LAST_USER);
  await store.forget(account);
  await fb.signOut(auth);
  store.notifyRemote();
  return true;
}

function schedule(ms) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
}

function fail(err) {
  if (!user) { setStatus('signedout'); return; }
  const offline = !navigator.onLine || err?.code === 'unavailable' || /network|fetch/i.test(err?.message || '');
  if (!offline) console.error(err);
  setStatus(offline ? 'offline' : 'error');
}

/** 한 번에 하나만 돌고, 도는 중에 또 부르면 끝난 뒤 한 번 더 돈다. */
export function sync() {
  if (!user) return Promise.resolve();
  if (running) { again = true; return running; }
  clearTimeout(timer);
  running = (async () => {
    setStatus('syncing');
    try {
      do {
        again = false;
        await pull();
        await push();
      } while (again);
      syncedAt = Date.now();
      setStatus('synced');
    } catch (err) {
      fail(err);
    } finally {
      running = null;
    }
  })();
  return running;
}

const path = (kind) => fb.collection(fs, 'users', user.uid, kind);
const strip = ({ syncedAt: _, ...doc }) => doc;

async function push() {
  for (const key of store.dirtyKeys()) {
    const [kind, id] = key.split(':');
    const rev = store.revision(key);
    const ref = fb.doc(path(kind), id);
    // 다른 기기가 방금 올린 내용을 덮지 않도록, 서버에 있는 것과 합쳐서 쓴다.
    const merged = await fb.runTransaction(fs, async (tx) => {
      const snap = await tx.get(ref);
      const remote = snap.exists() ? strip(snap.data()) : undefined;
      const result = mergers[kind](store.raw(kind, id), remote);
      if (!remote || !same(result, remote)) tx.set(ref, { ...result, syncedAt: fb.serverTimestamp() });
      return result;
    });
    await store.markClean(key, rev);
    if (await store.applyRemote(kind, merged)) store.notifyRemote();
  }
}

async function pull() {
  const account = user.uid;
  let changed = false;
  for (const kind of KINDS) {
    const cursor = (await store.getMeta(`cursor:${kind}`)) || 0;
    const from = fb.Timestamp.fromMillis(Math.max(0, cursor - OVERLAP));
    const snap = await fb.getDocs(fb.query(path(kind), fb.where('syncedAt', '>', from), fb.orderBy('syncedAt')));
    if (store.currentOwner() !== account) return;
    let last = cursor;
    for (const d of snap.docs) {
      last = Math.max(last, d.data().syncedAt.toMillis());
      if (await store.applyRemote(kind, strip(d.data()))) changed = true;
    }
    if (last !== cursor) await store.setMeta(`cursor:${kind}`, last);
  }
  if (changed) store.notifyRemote();
}
