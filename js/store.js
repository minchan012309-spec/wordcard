// 기기 안의 저장소(IndexedDB). 화면은 항상 여기서 읽고 여기에 쓴다.
// 서버 연동(sync.js)은 '아직 안 올린 것(dirty)' 목록을 보고 뒤에서 따로 돈다.
import { mergers, KINDS, emptyWordProgress, same } from './merge.js';

const GUEST = 'guest';

let db = null;
let owner = GUEST;
let data = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
let dirty = new Map();      // 'decks:abc' -> 바뀐 횟수
let writes = Promise.resolve();
const listeners = new Set();
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('wordcard') : null;
if (channel) {
  channel.onmessage = async (e) => {
    if (e.data.owner !== owner || !db) return;
    await loadAll();
    emit('remote');
  };
}

export const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
export const currentOwner = () => owner;
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (type) => listeners.forEach((fn) => fn(type));

const done = (req) => new Promise((ok, fail) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => fail(req.error);
});
const finished = (tx) => new Promise((ok, fail) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => fail(tx.error);
});

function openDb(name) {
  const req = indexedDB.open(`wordcard-${name}`, 1);
  req.onupgradeneeded = () => {
    for (const kind of KINDS) req.result.createObjectStore(kind, { keyPath: 'id' });
    req.result.createObjectStore('dirty');
    req.result.createObjectStore('meta');
  };
  return done(req);
}

async function loadAll() {
  const tx = db.transaction([...KINDS, 'dirty']);
  const [keys, ...lists] = await Promise.all([
    done(tx.objectStore('dirty').getAllKeys()),
    ...KINDS.map((kind) => done(tx.objectStore(kind).getAll())),
  ]);
  data = Object.fromEntries(KINDS.map((kind, i) => [kind, new Map(lists[i].map((d) => [d.id, d]))]));
  dirty = new Map(keys.map((k) => [k, dirty.get(k) || 1]));
}

/** 계정(또는 로그인 전 상태)에 맞는 저장소를 연다. 계정마다 완전히 분리된다. */
export async function open(name = GUEST) {
  await writes;
  if (db) db.close();
  db = await openDb(name);
  owner = name;
  dirty = new Map();
  await loadAll();
}

/** 로그인 전에 만든 단어장을 계정 저장소로 옮긴다. */
export async function adoptGuest(account) {
  await open(GUEST);
  const guest = KINDS.map((kind) => [kind, [...data[kind].values()]]);
  await open(account);
  for (const [kind, docs] of guest) for (const doc of docs) save(kind, doc);
  await writes;
  await destroy(GUEST);
}

/** 이 기기에 있는 계정 사본을 지우고 로그인 전 상태로 돌아간다. */
export async function forget(account) {
  await open(GUEST);
  await destroy(account);
}

function destroy(name) {
  return new Promise((ok, fail) => {
    const req = indexedDB.deleteDatabase(`wordcard-${name}`);
    req.onsuccess = () => ok();
    req.onblocked = () => ok();   // 다른 탭이 닫히면 지워진다
    req.onerror = () => fail(req.error);
  });
}

// 다른 탭이 먼저 쓴 내용을 덮지 않도록, 저장된 것과 합쳐서 쓴다.
function persist(kind, id, dirtyKey) {
  const target = db;
  const run = async () => {
    const tx = target.transaction([kind, 'dirty'], 'readwrite');
    const end = finished(tx);
    const store = tx.objectStore(kind);
    const merged = mergers[kind](data[kind].get(id), await done(store.get(id)));
    store.put(merged);
    if (dirtyKey) tx.objectStore('dirty').put(1, dirtyKey);
    await end;
    if (target === db) data[kind].set(id, mergers[kind](data[kind].get(id), merged));
    channel?.postMessage({ owner });
  };
  const job = writes.then(run);
  writes = job.catch((err) => { console.error(err); emit('error'); });
  return job;
}

function save(kind, doc) {
  const key = `${kind}:${doc.id}`;
  data[kind].set(doc.id, mergers[kind](data[kind].get(doc.id), doc));
  dirty.set(key, (dirty.get(key) || 0) + 1);
  const job = persist(kind, doc.id, key);
  job.catch(() => {});
  emit('local');
  return job;
}

export const flush = () => writes;

// ── 단어장 ────────────────────────────────────────────────

// 기기 시계가 어긋나도, 방금 본 기록보다는 항상 나중 시각이 되게 한다.
const after = (prev) => Math.max(Date.now(), (prev || 0) + 1);

export const decks = () => [...data.decks.values()]
  .filter((d) => !d.deleted).sort((a, b) => b.createdAt - a.createdAt);

export const deck = (id) => {
  const d = data.decks.get(id);
  return d && !d.deleted ? d : null;
};

export function createDeck(name, words, folder = '') {
  const now = Date.now();
  const doc = { id: uid(), name, folder, words: words.map((w) => ({ id: uid(), ...w })), createdAt: now, editedAt: now };
  save('decks', doc);
  return doc;
}

export function updateDeck(id, change) {
  const prev = data.decks.get(id);
  save('decks', { ...prev, ...change, editedAt: after(prev.editedAt) });
}

/** 다른 기기에도 삭제를 알려야 하므로, 내용만 비우고 삭제 표시를 남긴다. */
export const deleteDeck = (id) => updateDeck(id, { deleted: true, name: '', words: [] });

// ── 폴더 ──────────────────────────────────────────────────

export const folders = () => [...data.folders.values()]
  .filter((f) => !f.deleted).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
export const folder = (id) => folders().find((f) => f.id === id) || null;
/** 폴더가 다른 기기에서 지워졌으면 그 안의 단어장은 '폴더 없음'으로 보인다. */
export const folderOf = (d) => (d.folder && folder(d.folder) ? d.folder : '');

export function createFolder(name) {
  const now = Date.now();
  const doc = { id: uid(), name, createdAt: now, editedAt: now };
  save('folders', doc);
  return doc;
}
export function updateFolder(id, change) {
  const prev = data.folders.get(id);
  save('folders', { ...prev, ...change, editedAt: after(prev.editedAt) });
}
/** 폴더만 지운다. 안에 있던 단어장은 남는다. */
export const deleteFolder = (id) => updateFolder(id, { deleted: true, name: '' });

// ── 학습 기록 ──────────────────────────────────────────────

const progressDoc = (deckId) => data.progress.get(deckId) || { id: deckId, w: {}, tests: {} };
export const wordProgress = (deckId, wordId) => progressDoc(deckId).w[wordId] || emptyWordProgress();
export const tests = (deckId) => Object.values(progressDoc(deckId).tests).sort((a, b) => b.at - a.at);

const saveWords = (deckId, changed) => save('progress', { id: deckId, w: changed, tests: {} });

export function setStar(deckId, wordId, star) {
  const p = wordProgress(deckId, wordId);
  saveWords(deckId, { [wordId]: { ...p, star, starAt: after(p.starAt) } });
}

/** 칠한 표시를 저장한다. changed = { 단어 id: 표시 목록 } */
export function setMarks(deckId, changed) {
  saveWords(deckId, Object.fromEntries(Object.entries(changed).map(([id, marks]) => {
    const p = wordProgress(deckId, id);
    return [id, { ...p, marks, marksAt: after(p.marksAt) }];
  })));
}

export function recordStudy(deckId, wordId, change) {
  const p = wordProgress(deckId, wordId);
  saveWords(deckId, { [wordId]: { ...p, ...change, at: after(p.at) } });
}

export const addWrong = (deckId, wordId) =>
  recordStudy(deckId, wordId, { wrong: wordProgress(deckId, wordId).wrong + 1 });

/** 고른 단어의 3단계 학습을 처음부터 다시 하게 한다. 북마크와 틀린 횟수는 그대로 둔다. */
export function resetStages(deckId, wordIds) {
  const changed = {};
  for (const id of wordIds) {
    const p = wordProgress(deckId, id);
    changed[id] = { ...p, s1: false, s2: false, s3: false, at: after(p.at) };
  }
  saveWords(deckId, changed);
}

export function addTest(deckId, result) {
  const id = uid();
  save('progress', { id: deckId, w: {}, tests: { [id]: { id, at: Date.now(), ...result } } });
}

export function stageCounts(d, words = d.words) {
  const n = { s1: 0, s2: 0, s3: 0, total: words.length };
  for (const w of words) {
    const p = wordProgress(d.id, w.id);
    for (const s of ['s1', 's2', 's3']) if (p[s]) n[s]++;
  }
  return n;
}

// ── 연동(sync.js)이 쓰는 부분 ─────────────────────────────

export const dirtyKeys = () => [...dirty.keys()];
export const revision = (key) => dirty.get(key);
export const raw = (kind, id) => data[kind].get(id);

/** 서버에서 받은 문서를 합친다. 이 기기에 더 새로운 내용이 있으면 올릴 목록에 넣는다. */
export async function applyRemote(kind, remote) {
  const before = data[kind].get(remote.id);
  const merged = mergers[kind](before, remote);
  const key = `${kind}:${remote.id}`;
  const newer = !same(merged, remote);
  if (newer && !dirty.has(key)) dirty.set(key, 1);
  if (same(before, merged)) return false;
  data[kind].set(remote.id, merged);
  await persist(kind, remote.id, newer ? key : null);
  return true;
}

/** 올리는 사이에 또 바뀌지 않았을 때만 '올렸음'으로 표시한다. */
export async function markClean(key, rev) {
  if (dirty.get(key) !== rev) return;
  dirty.delete(key);
  const target = db;
  await writes;
  const tx = target.transaction('dirty', 'readwrite');
  tx.objectStore('dirty').delete(key);
  await finished(tx);
}

export async function getMeta(key) { return done(db.transaction('meta').objectStore('meta').get(key)); }
export async function setMeta(key, value) {
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  await finished(tx);
}

export const notifyRemote = () => emit('remote');
