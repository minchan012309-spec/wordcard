// 움직임. 화면이 바뀌거나 무언가를 눌렀을 때 짧고 부드럽게 움직인다.
// 기기에서 '동작 줄이기'를 켰으면 움직이지 않고 바로 바뀐다.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.22, .9, .24, 1)';
const NONE = { opacity: 1, transform: 'none' };
let still = false;

/** 다른 기기에서 온 내용을 반영할 때처럼 조용히 그려야 하면 fn 안에서 그린다. */
export function quietly(fn) {
  still = true;
  try { fn(); } finally { still = false; }
}

export function play(el, frames, { ms = 380, ease = EASE, delay = 0, pseudo } = {}) {
  if (still || calm.matches || !el?.isConnected || !el.animate) return null;
  return el.animate(frames, { duration: ms, easing: ease, delay, fill: 'backwards', pseudoElement: pseudo });
}

/** 여러 개가 차례로 떠오른다. */
export function rise(els, { y = 16, step = 30, delay = 0, most = 14 } = {}) {
  [...els].slice(0, most).forEach((el, i) => play(el, [{ opacity: 0, transform: `translateY(${y}px)` }, NONE], { delay: delay + i * step }));
}
export const slide = (el, x, opts) => play(el, [{ opacity: 0, transform: `translateX(${x}px)` }, NONE], opts);
export const pop = (el) => play(el, [{ transform: 'scale(.6)' }, { transform: 'scale(1.28)', offset: 0.45 }, { transform: 'none' }], { ms: 420 });
export const shake = (el) => play(el, [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { ms: 420, ease: 'ease-out' });

/** 지금 모습을 복사해 옆으로 내보낸다. 새 내용은 그 자리에 바로 그리면 된다. */
export function sendAway(el, x) {
  if (still || calm.matches || !el.isConnected) return;
  const ghost = el.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.inert = true;
  for (const n of ghost.querySelectorAll('[id]')) n.removeAttribute('id');
  el.after(ghost);
  play(ghost, [NONE, { opacity: 0, transform: `translateX(${x}px) scale(.97)` }], { ms: 260, ease: 'cubic-bezier(.4, 0, .7, .2)' }).finished.finally(() => ghost.remove());
}

/** 카드를 반쯤 뒤집었을 때 내용을 바꾸고 마저 뒤집는다. */
export async function flip(el, change) {
  const half = play(el, [{ transform: 'perspective(900px)' }, { transform: 'perspective(900px) rotateY(90deg)' }], { ms: 140, ease: 'ease-in' });
  if (half) await half.finished;
  change();
  play(el, [{ transform: 'perspective(900px) rotateY(-90deg)' }, { transform: 'perspective(900px)' }], { ms: 320 });
}

/** 0부터 세어 올라가는 숫자 */
export function countUp(el, to) {
  el.textContent = to;
  if (still || calm.matches || !to) return;
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, now - start) / 800);
    el.textContent = Math.round(to * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ── 고른 것 뒤의 판 ── 다른 것을 고르면 미끄러져 옮겨 간다. 화면을 새로 그려도 이름이 같으면 이어진다.
const SLIDE = 420;
const places = new Map();
let tapped = -1e4;
addEventListener('click', () => { tapped = performance.now(); }, true);

export function thumb(el, name, selected) {
  const plate = document.createElement('i');
  plate.className = 'thumb';
  plate.setAttribute('aria-hidden', 'true');
  el.prepend(plate);
  const place = () => {
    const on = el.querySelector(selected);
    plate.hidden = !on?.offsetWidth;
    if (plate.hidden) return;
    const now = { transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)`, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px` };
    Object.assign(plate.style, now);
    const t = performance.now();
    const last = places.get(name);
    const moved = last && last.now.transform !== now.transform;
    // 고르자마자 화면을 새로 그리면 새 판이 움직이던 자리에서 이어 간다.
    const trip = moved && t - tapped < SLIDE * 2 ? { from: last.now, at: t } : !moved && last?.at > t - SLIDE ? last : { at: -SLIDE };
    places.set(name, { now, from: trip.from, at: trip.at, x: last?.x });
    plate.getAnimations().forEach((x) => x.cancel());
    const run = trip.from && play(plate, [trip.from, now], { ms: SLIDE });
    if (run) run.currentTime = t - trip.at;
    // 줄이 칸보다 길면 고른 것이 가운데 오게 넘긴다.
    if (el.scrollWidth <= el.clientWidth) return;
    if (run) el.scrollLeft = last.x || 0;
    el.scrollTo({ left: on.offsetLeft + (on.offsetWidth - el.clientWidth) / 2, behavior: run ? 'smooth' : 'instant' });
  };
  el.addEventListener('scroll', () => {
    el.classList.toggle('cut', el.scrollLeft > 2);
    if (places.has(name)) places.get(name).x = el.scrollLeft;
  }, { passive: true });
  new ResizeObserver(place).observe(el);
  return place;
}

// ── 화면 전환 ──
const LISTS = '.home-top > *, .step-row, .quick a, .words > li, .part, .grid-cards > li, .tile, .lines > li, .col, .controls > *, .login > div > *, .set-row';
/** @param from 들어오는 쪽. 1은 오른쪽(더 깊은 화면), -1은 왼쪽(뒤로), 0은 같은 화면에서 내용만 바뀜 */
export function enter(root, from) {
  const main = root.querySelector('main');
  if (from) {
    slide(main, from * 36, { ms: 420 });
    slide(root.querySelector('.topbar h1'), from * 18);
  }
  const seen = new Map();
  for (const el of root.querySelectorAll(from ? LISTS : '.words > li, .part')) {
    const i = seen.get(el.parentNode) || 0;
    seen.set(el.parentNode, i + 1);
    if (i < 14) play(el, [{ opacity: 0, transform: 'translateY(18px)' }, NONE], { ms: 460, delay: 40 + i * 32 });
  }
  for (const bar of root.querySelectorAll('.done-bar b')) play(bar, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { ms: 700, delay: 160 });
  fillUp(root, 160);
}
/** 끝낸 만큼 칸에 색이 차오르고 원그래프가 돈다. */
export function fillUp(root, delay = 0) {
  for (const box of root.querySelectorAll('.fill')) play(box, [{ width: '0%' }, { width: box.style.getPropertyValue('--p') }], { ms: 800, delay, pseudo: '::before' });
  for (const arc of root.querySelectorAll('.ring .on')) play(arc, [{ strokeDasharray: '0 100' }, { strokeDasharray: arc.getAttribute('stroke-dasharray') }], { ms: 900, delay });
}
