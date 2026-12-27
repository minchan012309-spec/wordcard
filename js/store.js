// 기기 안의 저장소(IndexedDB). 화면은 항상 여기서 읽고 여기에 쓴다.
// 서버 연동(sync.js)은 '아직 안 올린 것(dirty)' 목록을 보고 뒤에서 따로 돈다.
import { mergers, KINDS, emptyWordProgress, same } from './merge.js';
import { dayOf, studyDay, isDue, isWrong, answered } from './review.js';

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
  if (SETS[id]) return gathered.get(id) || gather(id);
  const d = data.decks.get(id);
  return d && !d.deleted ? d : null;
};

// ── 모아 보기 ── 여러 단어장에서 모은 단어들. 단어장처럼 열어 공부하지만, 기록은 원래 단어장에 남는다.
export const SETS = { _due: '오늘 복습', _wrong: '틀린 단어', _star: '북마크' };
const IN_SET = { _due: isDue, _wrong: isWrong, _star: (p) => p.star };
const gathered = new Map();
const homeDeck = new Map();   // 단어 id → 원래 단어장 id
/** 지금 기록으로 다시 모은다. 공부하는 동안에는 모아 둔 목록이 바뀌지 않아야 해서, 화면을 새로 열 때만 부른다. */
export function gather(id) {
  const words = decks().flatMap((d) => d.words.filter((w) => IN_SET[id](wordProgress(d.id, w.id)))
    .map((w) => { homeDeck.set(w.id, d.id); return { ...w, group: d.name }; }));
  const set = { id, name: SETS[id], words, isSet: true, passed: {} };   // passed는 단계 이름 → 통과한 단어 id들
  gathered.set(id, set);
  return set;
}
/** 이 단어가 들어 있는 원래 단어장의 id */
export const deckIdOf = (deckId, wordId) => (SETS[deckId] ? homeDeck.get(wordId) : deckId);
/** 모아 보기마다 단어가 몇 개인지 */
export function setCounts() {
  const n = { _due: 0, _wrong: 0, _star: 0 };
  const now = Date.now();
  for (const d of decks()) for (const w of d.words) {
    const p = wordProgress(d.id, w.id);
    if (isDue(p, now)) n._due++;
    if (isWrong(p)) n._wrong++;
    if (p.star) n._star++;
  }
  return n;
}

/** 단어 id는 앱 전체에서 하나뿐이어야 하므로, 다른 단어장에서 베껴 와도 새로 붙인다. */
export const freshWords = (words) => words.map((w) => ({ ...w, id: uid() }));
export function createDeck(name, words, folder = '') {
  const now = Date.now();
  const doc = { id: uid(), name, folder, words: freshWords(words), createdAt: now, editedAt: now };
  save('decks', doc);
  return doc;
}

export function updateDeck(id, change) {
  const prev = data.decks.get(id);
  save('decks', { ...prev, ...change, editedAt: after(prev.editedAt) });
}

/** 단어를 다른 단어장으로 베낀다. 새 단어로 치므로 학습 기록은 따라가지 않는다. */
export const copyWords = (words, toId) => updateDeck(toId, { words: [...deck(toId).words, ...freshWords(words.map(({ group, ...w }) => ({ ...w, group: '' })))] });
/** 단어를 다른 단어장으로 옮긴다. 북마크와 학습 기록도 함께 간다. */
export function moveWords(fromId, ids, toId) {
  const words = deck(fromId).words.filter((w) => ids.has(w.id));
  const records = Object.fromEntries(words.map((w) => [w.id, progressDoc(fromId).w[w.id]]).filter(([, p]) => p));
  updateDeck(toId, { words: [...deck(toId).words, ...words] });
  if (Object.keys(records).length) save('progress', { id: toId, w: records, tests: {} });
  removeWords(fromId, ids);
}
/** 단어를 지운다. 돌려준 함수를 부르면 있던 자리에 되살린다. */
export function removeWords(deckId, ids) {
  const gone = deck(deckId).words.map((w, i) => [i, w]).filter(([, w]) => ids.has(w.id));
  updateDeck(deckId, { words: deck(deckId).words.filter((w) => !ids.has(w.id)) });
  return () => {
    const words = [...deck(deckId)?.words || []];
    for (const [i, w] of gone) if (!words.some((x) => x.id === w.id)) words.splice(i, 0, w);
    updateDeck(deckId, { words });
  };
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
export const wordProgress = (deckId, wordId) => progressDoc(deckIdOf(deckId, wordId)).w[wordId] || emptyWordProgress();
export const tests = (deckId) => Object.values(progressDoc(deckId).tests).sort((a, b) => b.at - a.at);

function saveWords(deckId, changed) {
  const byDeck = new Map();
  for (const [wordId, p] of Object.entries(changed)) {
    const id = deckIdOf(deckId, wordId);
    byDeck.set(id, { ...byDeck.get(id), [wordId]: p });
  }
  for (const [id, w] of byDeck) save('progress', { id, w, tests: {} });
}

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

export function recordStudy(deckId, wordId, change = {}) {
  const p = wordProgress(deckId, wordId);
  const today = dayOf(Date.now());
  saveWords(deckId, { [wordId]: { ...p, ...change, at: after(p.at), day: today } });
  if (studyDay(p) !== today) countToday(today);
}
/** 문제를 맞거나 틀린 것을 남긴다. first는 이번에 한 번에 맞혔는지, change는 함께 남길 것(통과한 단계) */
export const recordAnswer = (deckId, wordId, ok, first, change) =>
  recordStudy(deckId, wordId, { ...answered(wordProgress(deckId, wordId), ok, first), ...change });

// ── 날마다 공부한 단어 수 ──
const LOG = '_log';
/** 단어마다 마지막으로 공부한 날. 옮긴 단어는 기록이 두 곳에 남아 있어서 늦은 쪽만 센다. */
function lastDays() {
  const last = new Map();
  for (const doc of data.progress.values()) for (const [id, p] of Object.entries(doc.w)) {
    const day = studyDay(p);
    if (day !== null) last.set(id, Math.max(day, last.get(id) ?? day));
  }
  return [...last.values()];
}
const countToday = (today) => save('progress', { id: LOG, w: {}, tests: {}, days: { [today]: lastDays().filter((day) => day === today).length } });
/** 날 → 그날 공부한 단어 수. 기록을 남기기 전의 날은 단어마다 마지막으로 공부한 날로 채운다. */
export function studyDays() {
  const days = new Map();
  for (const day of lastDays()) days.set(day, (days.get(day) || 0) + 1);
  for (const [day, n] of Object.entries(progressDoc(LOG).days || {})) days.set(Number(day), Math.max(days.get(Number(day)) || 0, n));
  return days;
}

/** 고른 단어의 3단계 학습을 처음부터 다시 하게 한다. what은 되돌릴 것(단어 s, 유반의어 r, 예문 e). 북마크와 틀린 횟수는 그대로 둔다. */
export function resetStages(deckId, wordIds, what = 'sre') {
  const stages = [...what].flatMap((k) => [`${k}1`, `${k}2`, `${k}3`]);
  const changed = {};
  for (const id of wordIds) {
    if (SETS[deckId]) { for (const s of stages) deck(deckId).passed[s]?.delete(id); continue; }
    const p = wordProgress(deckId, id);
    const day = studyDay(p);
    changed[id] = { ...p, ...Object.fromEntries(stages.filter((s) => s in p).map((s) => [s, false])), at: after(p.at), ...(day !== null && { day }) };
  }
  saveWords(deckId, changed);
}
/** 한 단계(s1, r2, e3 …)를 통과했는지. 모아 보기는 원래 단어장의 단계와 따로 센다. */
export const passed = (d, wordId, stage) => !!(d.isSet ? d.passed[stage]?.has(wordId) : wordProgress(d.id, wordId)[stage]);
// 유의어·반의어나 예문 해석을 아는 것은 단어의 뜻을 아는 것과 달라서, 틀린 단어와 다시 볼 날을 정하는 데 쓰지 않는다.
const asksWord = (stage) => /^(s.|e[23])$/.test(stage);
export function pass(d, wordId, stage, first) {
  if (d.isSet) (d.passed[stage] ||= new Set()).add(wordId);
  const change = d.isSet ? {} : { [stage]: true };
  // 단어 암기는 스스로 매기는 것이라 맞힌 것으로 치지 않는다.
  asksWord(stage) && stage !== 's1' ? recordAnswer(d.id, wordId, true, first, change) : recordStudy(d.id, wordId, change);
}
export const miss = (d, wordId, stage) => (asksWord(stage) ? recordAnswer(d.id, wordId, false) : recordStudy(d.id, wordId));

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

// ── 백업 ──────────────────────────────────────────────────

export const backup = () => ({ app: 'ssok', at: Date.now(), ...Object.fromEntries(KINDS.map((kind) => [kind, [...data[kind].values()].filter((x) => !x.deleted)])) });
/** 백업을 지금 것과 합친다. 양쪽에 다 있으면 나중에 고친 쪽이 남고, 지운 것은 되살아난다. 돌아온 단어장 수를 돌려준다. */
export function restore(file) {
  if (file?.app !== 'ssok' || !KINDS.every((kind) => Array.isArray(file[kind]) && file[kind].every((x) => typeof x?.id === 'string'))) throw new Error('not a backup');
  let n = 0;
  for (const kind of KINDS) for (const doc of file[kind]) {
    const now = data[kind].get(doc.id);
    if (kind === 'decks' && (!now || now.deleted)) n++;
    save(kind, now?.deleted ? { ...doc, editedAt: after(now.editedAt) } : doc);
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
