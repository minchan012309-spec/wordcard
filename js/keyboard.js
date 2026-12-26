// 폰에서 글쓰기 칸을 누르면 키보드가 화면 아래쪽을 덮는다.
// 키보드가 떠 있는 동안에만 남은 높이를 알려 주고, 그 안에 맞춰 그리는 일은 app.css의 .typing이 한다.
const seen = window.visualViewport;
const root = document.documentElement;
const WRITABLE = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="color"])';

function fit() {
  // 확대해서 볼 때도 높이가 줄어드니 배율을 곱해 키보드가 가린 만큼만 잰다.
  const hidden = Math.max(innerHeight, root.clientHeight) - seen.height * seen.scale;
  const up = hidden > 140 && !!document.activeElement?.matches(WRITABLE);
  root.classList.toggle('typing', up);
  root.classList.remove('tight');
  if (!up) return;
  root.style.setProperty('--seen', `${Math.round(seen.height)}px`);
  root.style.setProperty('--seen-top', `${Math.round(seen.offsetTop)}px`);
  // 문제가 다 들어가지 않으면 글자를 더 줄인다. 쓰는 동안 문제가 보여야 한다.
  const ask = document.querySelector('.study .s-q');
  if (ask && ask.scrollHeight > ask.clientHeight + 1) root.classList.add('tight');
}

/** 문제가 바뀌며 입력 칸이 새로 그려질 때 화면이 들썩이지 않게 한 박자 뒤에 잰다. */
let waiting = 0;
const soon = () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(fit); };
export function watchKeyboard() {
  if (!seen) return;
  for (const type of ['resize', 'scroll']) seen.addEventListener(type, soon);
  for (const type of ['focusin', 'focusout', 'click', 'submit']) document.addEventListener(type, soon);
}
