// AI 목소리의 화면 쪽. 자주 쓰는 단어는 미리 만들어 둔 소리(voice/)를 받아서 튼다.
// 거기 없는 단어와 숙어는 설정에서 AI 목소리를 받은 기기에서만 그 자리에서 만든다. 한 번 쓴 소리는 저장해 둔다.
import { wake, canPlay } from './audio.js';

const CACHE = 'ai-voice-1';
const READY = 'wordcard:ai-voice';
const TRIES = 'wordcard:ai-voice-tries';
const base = new URL('../', import.meta.url);

export const VOICES = [['ai:af_sarah', 'AI 여자 목소리'], ['ai:am_fenrir', 'AI 남자 목소리']];
/** 예전에 쓰던 목소리를 골라 둔 기기는 새 목소리로 이어 준다. */
export const RENAMED = { 'ai:af_heart': 'ai:af_sarah', 'ai:am_michael': 'ai:am_fenrir' };
export const isAi = (voice) => VOICES.some(([v]) => v === voice);
export const supported = ['Worker', 'caches', 'DecompressionStream', 'AudioContext', 'WebAssembly'].every((k) => k in window) && !!window.crypto?.subtle;
export const installed = () => supported && localStorage.getItem(READY) === '1';
// 켜는 도중에 브라우저가 꺼지는 일이 되풀이되면 메모리가 모자란 기기로 보고 더 시도하지 않는다.
export const gaveUp = () => Number(localStorage.getItem(TRIES)) >= 3;
export const usable = () => installed() && !gaveUp();
/** 미리 만들어 둔 소리가 있는 목소리. 아무것도 받지 않아도 고를 수 있다. */
const PACKS = ['ai:af_sarah', 'ai:am_fenrir'];
export const ready = (voice) => isAi(voice) && (usable() || (canPlay && 'caches' in window && PACKS.includes(voice)));

const pc = matchMedia('(hover: hover)').matches && navigator.hardwareConcurrency >= 8 && (navigator.deviceMemory ?? 8) >= 8;
const SOLO = 'wordcard:ai-voice-solo';
const tries = (n) => localStorage.setItem(TRIES, Math.max(0, Number(localStorage.getItem(TRIES)) + n));

// ── 일꾼 ── 소리 하나에 1~2초가 걸리므로 넉넉한 PC에서는 둘이 나눠 만든다. 한 일꾼은 한 번에 하나만 한다.
const crew = [];
let idle = 0;
const most = () => (pc && !localStorage.getItem(SOLO) ? 2 : 1);
function join() {
  const c = { item: null, wait: null, proven: false, first: !crew.length, worker: new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' }) };
  // 켜다가 브라우저가 꺼지면 이 표시가 남는다. 다음에는 하나만 켜거나, 거듭되면 켜지 않는다.
  if (c.first) tries(1); else localStorage.setItem(SOLO, '1');
  c.worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) { tell(data.progress); return; }
    const { ok, no } = c.wait;
    c.wait = null;
    if (data.error) { no(new Error(data.error)); return; }
    if (!c.proven) { c.proven = true; localStorage.removeItem(c.first ? TRIES : SOLO); }
    ok(data.sound);
  };
  c.worker.onerror = (e) => { e.preventDefault(); leave(c, new Error(e.message || 'worker')); };
  crew.push(c);
  return c;
}
function leave(c, err = new Error('stopped')) {
  if (!crew.includes(c)) return;
  c.worker.terminate();
  crew.splice(crew.indexOf(c), 1);
  if (!c.proven && err.message === 'stopped') c.first ? tries(-1) : localStorage.removeItem(SOLO);
  c.wait?.no(err);
}
const stop = () => [...crew].forEach((c) => leave(c));
const ask = (c, message) => new Promise((ok, no) => { c.wait = { ok, no }; c.worker.postMessage(message); });
// 쓰지 않을 때는 메모리를 돌려준다.
const rest = (ms = pc ? 600000 : 120000) => { clearTimeout(idle); idle = setTimeout(() => { if (crew.every((c) => !c.item)) stop(); }, ms); };
document.addEventListener('visibilitychange', () => { if (crew.length) rest(document.hidden ? 60000 : undefined); });
// 켜는 도중에 사용자가 화면을 닫은 것은 실패로 세지 않는다. (브라우저가 꺼질 때는 이 신호가 오지 않는다)
let closing = false;
addEventListener('pagehide', () => { closing = true; stop(); });
addEventListener('pageshow', () => { closing = false; });

// ── 받기와 지우기 ──
let installing = null;
export const progress = { value: 0, listeners: new Set() };
function tell(v) { progress.value = v; progress.listeners.forEach((f) => f(v)); }
export const isInstalling = () => !!installing;
export function install() {
  installing ||= (async () => {
    tell(0);
    stop();
    localStorage.removeItem(TRIES);
    localStorage.removeItem(SOLO);
    try {
      await ask(join(), { install: true });
      localStorage.setItem(READY, '1');
      made = null;
      navigator.storage?.persist?.().catch(() => {});   // 브라우저가 멋대로 지우지 않게 부탁한다
    } finally {
      stop();   // 내려받느라 쓴 메모리를 비우고 새로 켠다
      installing = null;
      warm();
    }
  })();
  return installing;
}
export async function remove() {
  localStorage.removeItem(READY);
  line.forEach((x) => x.no(new Error('removed')));
  line = [];
  stop();
  made = null;
  memory.clear();
  await caches.delete(CACHE);
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) if (req.url.includes('/vendor/voice/')) await cache.delete(req);
  }
}

// ── 소리 만들기 ── 줄의 맨 앞부터 만든다. 지금 들으려는 단어가 맨 앞, 미리 만드는 단어(early)는 그 뒤다.
const clean = (text) => text.replace(/\([^)]*\)|[~…]/g, ' ').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim();
const keyOf = ({ text, pos, voice }) => new URL(`ai-voice/${voice.slice(3)}/${pos || '-'}/${encodeURIComponent(text)}.wav`, base).href;
let line = [];
let made = null;               // 저장해 둔 소리의 목록
const memory = new Map();      // 최근에 쓴 소리. 저장소를 거치지 않고 바로 튼다.
// ── 미리 만들어 둔 소리 ── 여러 단어를 이어 붙인 파일에서 필요한 만큼만 잘라 받는다. 단어 하나에 3KB쯤이다.
const packs = new Map();
function pack(voice) {
  if (!PACKS.includes(voice)) return null;
  if (!packs.has(voice)) {
    const folder = new URL(`voice/${voice.slice(3)}/`, base);
    packs.set(voice, fetch(new URL('index.json', folder)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`voice index ${r.status}`)))).then(({ files, same }) => {
      const words = new Map();
      files.forEach((text, i) => {
        let at = 0;
        for (const line of text.split('\n')) {
          const cut = line.lastIndexOf(' ');
          const size = Number(line.slice(cut + 1));
          words.set(line.slice(0, cut), { url: new URL(`${i + 1}.bin`, folder).href, at, size });
          at += size;
        }
      });
      for (const [word, other] of Object.entries(same)) words.set(word, words.get(other));
      return words;
    }).catch((err) => { packs.delete(voice); console.warn('AI voice', err); return new Map(); }));
  }
  return packs.get(voice);
}
/** 품사에 따라 다르게 읽는 단어는 'record/동'처럼 따로 들어 있다. */
const inPack = async ({ text, pos, voice }) => {
  const words = await pack(voice);
  const word = text.toLowerCase();
  return words?.get(`${word}/${pos}`) || words?.get(word);
};
const fetching = new Map();
function fetchPart(key, { url, at, size }) {
  if (!fetching.has(key)) {
    fetching.set(key, (async () => {
      const res = await fetch(url, { headers: { range: `bytes=${at}-${at + size - 1}` } });
      if (!res.ok) throw new Error(`voice ${res.status}`);
      const all = await res.arrayBuffer();
      const sound = res.status === 206 ? all : all.slice(at, at + size);
      keep(key, sound);
      await store(key, sound, 'audio/mpeg');
      return sound;
    })().finally(() => fetching.delete(key)));
  }
  return fetching.get(key);
}
async function store(key, sound, type) {
  try {
    await (await caches.open(CACHE)).put(key, new Response(sound.slice(0), { headers: { 'content-type': type } }));
    (await saved()).add(key);
  } catch (err) { console.warn('AI voice', err); }   // 저장 공간이 모자라도 소리는 튼다
}
const saved = () => (made ||= (async () => {
  const cache = await caches.open(CACHE);
  const all = await cache.keys();
  // 더 쓰지 않는 목소리로 만든 소리는 지운다.
  const old = Object.keys(RENAMED).map((v) => new URL(`ai-voice/${v.slice(3)}/`, base).href);
  const isOld = (r) => old.some((o) => r.url.startsWith(o));
  await Promise.all(all.filter(isOld).map((r) => cache.delete(r)));
  return new Set(all.filter((r) => !isOld(r)).map((r) => r.url));
})());
function keep(key, sound) {
  memory.delete(key);
  memory.set(key, sound);
  if (memory.size > 300) memory.delete(memory.keys().next().value);
  return sound;
}
function queueUp(job, early) {
  const item = { key: keyOf(job), job, early };
  item.done = new Promise((ok, no) => { Object.assign(item, { ok, no }); });
  item.done.catch(() => {});
  return item;
}
async function make(job) {
  const key = keyOf(job);
  if (memory.has(key)) return keep(key, memory.get(key));
  if ((await saved()).has(key)) {
    const hit = await (await caches.open(CACHE)).match(key);
    if (hit) return keep(key, await hit.arrayBuffer());
  }
  const part = await inPack(job);
  if (part) return fetchPart(key, part);
  if (!usable()) throw new Error('not in the pack');
  const now = crew.find((c) => c.item?.key === key)?.item;
  if (now) return now.done;
  const old = line.find((x) => x.key === key) || queueUp(job);
  old.early = false;
  line = [old, ...line.filter((x) => x !== old)];
  next();
  return old.done;
}
function next() {
  while (line.length && !installing && !closing && installed()) {
    const c = crew.find((x) => !x.item) || (crew.length < most() && crew.every((x) => x.proven) ? join() : null);
    if (!c) return;
    work(c, line.shift());
  }
}
async function work(c, item) {
  c.item = item;
  const { key, job } = item;
  try {
    const sound = await ask(c, { text: job.text, pos: job.pos, name: job.voice.slice(3) });
    keep(key, sound);
    item.ok(sound);
    await store(key, sound, 'audio/wav');
  } catch (err) {
    if (err.message === 'no model') localStorage.removeItem(READY);   // 저장본이 지워졌다
    item.no(err);
  }
  c.item = null;
  rest();
  next();
}
/** 처음 누를 때 기다리지 않게 앱을 열 때 미리 켜 둔다. */
export function warm() {
  if (!usable() || installing || crew.length) return;
  const c = join();
  c.item = { key: '' };
  ask(c, { warm: true }).catch((err) => console.warn('AI voice', err)).finally(() => { c.item = null; rest(); if (crew.includes(c)) next(); });
}
/** 곧 들을 단어들을 이 순서로 미리 만들어 둔다. 앞에 부탁한 것 중 아직 안 만든 것은 버린다. */
let asked = 0;
export async function prepare(words, voice) {
  const mine = ++asked;
  const [have, there] = await Promise.all([saved(), pack(voice)]);
  if (mine !== asked) return;
  const parts = [];
  line = line.filter((x) => !x.early);
  const seen = new Set([...line, ...crew.map((c) => c.item)].map((x) => x?.key));
  for (const { text, pos } of words) {
    const item = queueUp({ text: clean(text), pos, voice }, true);
    if (!item.job.text || seen.has(item.key) || have.has(item.key)) continue;
    seen.add(item.key);
    const part = there && await inPack(item.job);
    if (part) parts.push([item.key, part]); else if (usable()) line.push(item);
  }
  next();
  // 한꺼번에 몰리지 않게 여섯 개씩 받는다.
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (parts.length && mine === asked) {
      const [key, part] = parts.shift();
      try { await fetchPart(key, part); } catch { return; }   // 인터넷이 끊겼으면 누를 때 다시 받는다
    }
  }));
}
/** 마우스를 올린 단어는 곧 누를 수 있으니 미리 만드는 단어 중 맨 앞으로 옮긴다. */
export function soon(text, pos, voice) {
  const key = keyOf({ text: clean(text), pos, voice });
  const item = line.find((x) => x.key === key && x.early);
  if (item) line = [...line.filter((x) => !x.early), item, ...line.filter((x) => x.early && x !== item)];
}

// ── 들려주기 ──
let playing = null;
let wanted = 0;
export async function say(text, pos, voice) {
  const mine = ++wanted;
  // 무음 모드인 아이폰에서도 발음은 들려야 한다.
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  const ctx = wake();
  const sound = await make({ text: clean(text), pos, voice });
  if (mine !== wanted) return;   // 기다리는 사이 다른 단어를 눌렀다
  if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((ok) => { setTimeout(ok, 300); })]).catch(() => {});
  if (ctx.state !== 'running' || mine !== wanted) return;   // 화면을 한 번도 누르지 않았으면 브라우저가 소리를 막는다
  const buffer = await ctx.decodeAudioData(sound.slice(0));
  if (mine !== wanted) return;
  try { playing?.stop(); } catch { /* 이미 끝났다 */ }
  playing = ctx.createBufferSource();
  playing.buffer = buffer;
  playing.connect(ctx.destination);
  playing.start();
}
