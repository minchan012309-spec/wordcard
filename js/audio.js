// 앱이 직접 내는 소리는 장치 하나를 함께 쓴다. (아이폰은 여러 개를 만들지 못한다)
let ctx = null;
export const canPlay = 'AudioContext' in window;

// 아이폰·아이패드는 앱이 소리를 내면 듣던 노래를 멈춘다. 방식을 정하면 노래와 섞어서 낼 수 있다.
const session = navigator.audioSession;
export const canMix = canPlay && !!session;
let mixing = false;
const setType = (type) => { if (session && session.type !== type) session.type = type; };
/** 다른 앱의 노래를 멈추지 않고 그 위에 소리를 낼지 */
export const mixWithMusic = (on) => { mixing = on; setType(on ? 'ambient' : 'auto'); };
/** 단어를 읽기 전에 부른다. 섞지 않을 때는 무음 모드인 아이폰에서도 발음이 들리게 한다. (섞으면 무음 모드를 따른다) */
export const readyToSpeak = () => setType(mixing ? 'ambient' : 'playback');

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
