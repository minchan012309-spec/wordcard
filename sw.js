// 오프라인에서도 앱이 열리게 한다. 인터넷이 되면 항상 최신 파일을 쓰고, 안 되면 저장본을 쓴다.
const CACHE = 'wordcard-v1';
const FILES = [
  './', 'css/app.css', 'css/print.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/main.js', 'js/ui.js', 'js/motion.js', 'js/voice.js', 'js/ai-voice.js', 'js/audio.js', 'js/keyboard.js', 'js/voice-worker.js', 'js/store.js', 'js/merge.js', 'js/sync.js', 'js/firebase-config.js', 'js/word.js', 'js/review.js',
  'js/importer.js', 'js/quiz.js', 'js/inflect.js', 'js/exam.js', 'js/prompt.js', 'js/sample.js', 'js/scope.js', 'js/course.js', 'js/marks.js', 'js/marker.js',
  'js/views/home.js', 'js/views/manage.js', 'js/views/search.js', 'js/views/settings.js', 'js/views/import.js', 'js/views/deck.js', 'js/views/edit.js', 'js/views/board.js', 'js/views/ask.js', 'js/views/cards.js', 'js/views/learn.js', 'js/views/test.js', 'js/views/print.js', 'js/views/account.js',
  'vendor/firebase.js', 'vendor/excel.js', 'assets/wordcard-template.xlsx',
  ...['Pretendard', 'Paperlogy', 'SUIT'].flatMap((f) => ['Regular', 'SemiBold', 'Bold'].map((w) => `fonts/${f}-${w}.woff2`)),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('wordcard-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/voice\/\w+\/\d+\.bin$/.test(url.pathname)) return;   // 필요한 부분만 잘라 받는 파일은 앱이 직접 저장한다
  // 글꼴과 AI 목소리 파일은 바뀌지 않으니 저장본을 먼저 쓴다. (목소리 파일을 바꾸면 폴더 이름도 바꿔야 한다)
  e.respondWith(/\/fonts\/|\/vendor\/voice\//.test(url.pathname) ? cacheFirst(e.request) : networkFirst(e.request));
});

async function cacheFirst(req) { return (await caches.match(req)) || save(req, await fetch(req)); }
async function networkFirst(req) {
  try { return await save(req, await fetch(req, { cache: 'no-cache' })); }
  catch (err) {
    const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await caches.match('./'));
    if (hit) return hit;
    throw err;
  }
}
async function save(req, res) {
  if (res.ok) { const copy = res.clone(); (await caches.open(CACHE)).put(req, copy); }
  return res;
}
