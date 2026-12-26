// 발음 목소리 고르기. 크롬에 들어 있는 구글 영어 음성이 기본이고, 없으면 가장 자연스러운 것을 쓴다. 기기마다 들어 있는 음성이 달라서 이름으로 자연스러운 것을 가려낸다.
// 맥과 아이폰에는 장난용 음성(Albert, Bells 등)과 기계음(Eddy, Flo 등)이 섞여 있다.
const JOKE = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|princess|ralph|bruce|agnes|vicki|victoria)\b/i;
const ROBOT = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b|espeak|compact/i;
const GOOD = [[/natural|neural/i, 100], [/premium|프리미엄|고급/i, 90], [/siri/i, 80], [/enhanced|향상/i, 70], [/^google us english/i, 200], [/^google/i, 45],
  [/^(ava|zoe|allison|susan|evan|nathan|joelle|noelle|tom|jamie|serena)\b/i, 40], [/^(samantha|alex)\b/i, 38], [/^(aria|jenny|guy|zira|daniel|karen|moira)\b|microsoft/i, 20]];

function score(v) {
  const lang = v.lang.replace('_', '-').toLowerCase();
  if (!lang.startsWith('en') || JOKE.test(v.name)) return -1;
  return 10 + Math.max(0, ...GOOD.filter(([re]) => re.test(v.name)).map(([, n]) => n)) + (lang === 'en-us' ? 25 : lang === 'en-gb' ? 5 : 0) - (ROBOT.test(v.name) ? 60 : 0);
}
/** 쓸 만한 영어 음성을 자연스러운 순서로 */
export const goodVoices = (all) => all.map((v) => [score(v), v]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, v]) => v);
/** 골라 둔 음성이 있으면 그것을, 없으면 가장 자연스러운 것을 쓴다. */
export const pickVoice = (all, saved) => all.find((v) => v.voiceURI === saved) || goodVoices(all)[0] || all.find((v) => /^en/i.test(v.lang)) || null;
