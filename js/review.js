// 언제 다시 볼지, 며칠이나 공부했는지 정하는 규칙. 화면이나 저장소와 무관한 순수 함수만 둔다.
//
// 단어마다 lv(0~6)와 lvAt(마지막으로 맞거나 틀린 시각)를 남긴다.
// 제때 다시 보고 맞히면 간격이 1일, 3일, 7일 … 로 길어지고, 틀리면 처음으로 돌아간다.
const GAP = [0, 1, 3, 7, 14, 30, 60];

/** 1970년부터 며칠째인지. 밤늦게 공부한 것도 그날로 치려고 새벽 4시에 날이 바뀐다. */
export const dayOf = (at) => Math.floor((at - new Date(at).getTimezoneOffset() * 6e4 - 4 * 36e5) / 864e5);
/** 이 단어를 마지막으로 공부한 날. 예전 기록에는 day가 없어서 at으로 본다. */
export const studyDay = (p) => p.day ?? (p.at ? dayOf(p.at) : null);

/** 예전 기록에는 lv가 없다. 틀린 적이 있으면 0, 리콜이나 스펠을 통과했으면 1로 본다. */
export const levelOf = (p) => p.lv ?? (p.wrong ? 0 : p.s2 || p.s3 ? 1 : null);

/** 틀린 뒤로 아직 한 번에 맞히지 못한 단어 */
export const isWrong = (p) => p.wrong > 0 && levelOf(p) === 0;

/** 오늘 다시 볼 단어. 오늘 틀린 것은 내일부터 나온다. */
export function isDue(p, now = Date.now()) {
  const lv = levelOf(p);
  return lv !== null && dayOf(now) - dayOf(p.lvAt || p.at || 0) >= Math.max(1, GAP[lv]);
}

/** 문제 하나를 풀고 나서 바뀌는 기록. first는 이번에 틀린 적 없이 한 번에 맞혔는지 */
export function answered(p, ok, first = true, now = Date.now()) {
  if (!ok) return { wrong: p.wrong + 1, lv: 0, lvAt: now };
  const lv = levelOf(p);
  if (!first || (lv > 0 && !isDue(p, now))) return {};   // 틀렸다가 맞힌 것과 같은 날 또 맞힌 것은 세지 않는다
  return { lv: Math.min(GAP.length - 1, lv + 1), lvAt: now };
}

/** 월요일부터 일요일까지 이번 주 7일 */
export function weekOf(today) {
  const monday = today - ((today + 3) % 7);
  return Array.from({ length: 7 }, (_, i) => monday + i);
}
/** 며칠째 이어서 공부하고 있는지. 오늘 아직 안 했으면 어제까지를 센다. */
export function streakOf(days, today) {
  let n = 0;
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) n++;
  return n;
}
