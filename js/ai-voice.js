// AI 목소리의 화면 쪽. 설정에서 받은 기기에서만 쓴다. 한 번 만든 소리는 저장해 두고 다시 쓴다.
const CACHE = 'ai-voice-1';
const READY = 'wordcard:ai-voice';
const TRIES = 'wordcard:ai-voice-tries';
const base = new URL('../', import.meta.url);

export const VOICES = [['ai:af_heart', 'AI 여자 목소리'], ['ai:am_michael', 'AI 남자 목소리']];
export const isAi = (voice) => VOICES.some(([v]) => v === voice);
export const supported = ['Worker', 'caches', 'DecompressionStream', 'AudioContext', 'WebAssembly'].every((k) => k in window) && !!window.crypto?.subtle;
export const installed = () => supported && localStorage.getItem(READY) === '1';
// 켜는 도중에 브라우저가 꺼지는 일이 되풀이되면 메모리가 모자란 기기로 보고 더 시도하지 않는다.
export const gaveUp = () => Number(localStorage.getItem(TRIES)) >= 3;
export const usable = () => installed() && !gaveUp();

// ── 일꾼 ──
let worker = null;
let idle = 0;
const waiting = new Map();
let onProgress = null;
let nextId = 1;
function start() {
  clearTimeout(idle);
  if (worker) return worker;
  worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) { onProgress?.(data.progress); return; }
    const job = waiting.get(data.installed ? 0 : data.id ?? 0);
    waiting.delete(data.installed ? 0 : data.id ?? 0);
    if (data.error) job?.no(new Error(data.error)); else job?.ok(data.sound);
  };
  worker.onerror = (e) => { e.preventDefault(); stop(new Error(e.message || 'worker')); };
  return worker;
}
function stop(err = new Error('stopped')) {
  worker?.terminate();
  worker = null;
  for (const job of waiting.values()) job.no(err);
  waiting.clear();
}
// 쓰지 않을 때는 메모리를 돌려준다.
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size) stop(); }, 90000); };

// ── 받기와 지우기 ──
let installing = null;
export const progress = { value: 0, listeners: new Set() };
const tell = (v) => { progress.value = v; progress.listeners.forEach((f) => f(v)); };
export const isInstalling = () => !!installing;
export function install() {
  installing ||= (async () => {
    tell(0);
    onProgress = tell;
    localStorage.removeItem(TRIES);
    try {
      const w = start();
      await new Promise((ok, no) => { waiting.set(0, { ok, no }); w.postMessage({ install: true }); });
      localStorage.setItem(READY, '1');
      navigator.storage?.persist?.().catch(() => {});   // 브라우저가 멋대로 지우지 않게 부탁한다
    } finally { installing = null; onProgress = null; rest(); next(); }
  })();
  return installing;
}
export async function remove() {
  localStorage.removeItem(READY);
  line.forEach((x) => x.no(new Error('removed')));
  line = [];
  stop();
  await busy?.done.catch(() => {});   // 만들던 것이 끝난 뒤에 지워야 다시 생기지 않는다
  localStorage.removeItem(TRIES);
  await caches.delete(CACHE);
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) if (req.url.includes('/vendor/voice/')) await cache.delete(req);
  }
}

// ── 소리 만들기 ── 한 번에 하나씩. 지금 들으려는 단어가 먼저다.
const clean = (text) => text.replace(/\([^)]*\)|[~…]/g, ' ').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim();
const keyOf = ({ text, pos, voice }) => new URL(`ai-voice/${voice.slice(3)}/${pos || '-'}/${encodeURIComponent(text)}.wav`, base).href;
let line = [];
let busy = null;
let starting = false;
const count = (n) => localStorage.setItem(TRIES, Math.max(0, Number(localStorage.getItem(TRIES)) + n));
// 켜는 도중에 사용자가 화면을 닫은 것은 실패로 세지 않는다. (브라우저가 꺼질 때는 이 신호가 오지 않는다)
addEventListener('pagehide', () => { if (starting) { starting = false; count(-1); } });
function make(job) {
  const key = keyOf(job);
  if (busy?.key === key) return busy.done;
  const old = line.find((x) => x.key === key);
  if (old) { old.early = false; line = [old, ...line.filter((x) => x !== old)]; return old.done; }
  const item = { key, job };
  item.done = new Promise((ok, no) => { Object.assign(item, { ok, no }); });
  line.unshift(item);
  next();
  return item.done;
}
async function next() {
  if (busy || !line.length || installing) return;
  busy = line.shift();
  const { key, job, ok, no } = busy;
  try {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) ok(await hit.arrayBuffer());
    else {
      if (!installed()) throw new Error('removed');
      const fresh = !worker;
      if (fresh) count(1);
      starting = fresh;
      const w = start();
      const id = nextId++;
      const sound = await new Promise((yes, bad) => { waiting.set(id, { ok: yes, no: bad }); w.postMessage({ id, text: job.text, pos: job.pos, name: job.voice.slice(3) }); });
      starting = false;
      if (fresh) localStorage.removeItem(TRIES);
      await cache.put(key, new Response(sound.slice(0), { headers: { 'content-type': 'audio/wav' } })).catch(() => {});
      ok(sound);
    }
  } catch (err) {
    if (err.message === 'no model') localStorage.removeItem(READY);   // 저장본이 지워졌다
    no(err);
  }
  busy = null;
  starting = false;
  rest();
  next();
}

// ── 들려주기 ──
let ctx = null;
let playing = null;
let wanted = 0;
/** 아이폰은 화면을 눌렀을 때만 소리를 켤 수 있어서, 누를 때마다 준비해 둔다. */
export function wake() {
  if (!ctx) {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx = new AudioContext();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export async function say(text, pos, voice) {
  const mine = ++wanted;
  wake();
  const sound = await make({ text: clean(text), pos, voice });
  if (mine !== wanted) return;   // 기다리는 사이 다른 단어를 눌렀다
  const buffer = await ctx.decodeAudioData(sound.slice(0));
  if (mine !== wanted) return;
  try { playing?.stop(); } catch { /* 이미 끝났다 */ }
  playing = ctx.createBufferSource();
  playing.buffer = buffer;
  playing.connect(ctx.destination);
  playing.start();
}
/** 곧 들을 단어들을 미리 만들어 둔다. 앞에 부탁한 것 중 아직 안 만든 것은 버린다. */
export function prepare(words, voice) {
  line.filter((x) => x.early).forEach((x) => x.no(new Error('dropped')));
  line = line.filter((x) => !x.early);
  for (const { text, pos } of words) {
    const job = { text: clean(text), pos, voice };
    const item = { key: keyOf(job), job, early: true };
    if (!job.text || busy?.key === item.key) continue;
    item.done = new Promise((ok, no) => { Object.assign(item, { ok, no }); });
    item.done.catch(() => {});
    line.push(item);
  }
  next();
}
