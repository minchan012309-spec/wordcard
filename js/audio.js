// 앱이 직접 내는 소리는 장치 하나를 함께 쓴다. (아이폰은 여러 개를 만들지 못한다)
let ctx = null;
export const canPlay = 'AudioContext' in window;
/** 아이폰은 화면을 눌렀을 때만 소리를 켤 수 있어서, 누를 때마다 준비해 둔다. */
export function wake() {
  ctx ||= new AudioContext();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// 맞으면 올라가는 두 음, 틀리면 낮게 내려가는 두 음. [높이, 시작, 길이]
const TONES = { right: ['sine', 0.16, [[784, 0, 0.16], [1175, 0.09, 0.32]]], wrong: ['triangle', 0.2, [[294, 0, 0.16], [220, 0.12, 0.28]]] };
export function chime(kind) {
  if (!canPlay) return;
  const c = wake();
  const [type, loud, notes] = TONES[kind];
  for (const [pitch, start, long] of notes) {
    const tone = c.createOscillator();
    const gain = c.createGain();
    const at = c.currentTime + 0.01 + start;
    tone.type = type;
    tone.frequency.value = pitch;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + long);
    tone.connect(gain).connect(c.destination);
    tone.start(at);
    tone.stop(at + long + 0.02);
  }
}
