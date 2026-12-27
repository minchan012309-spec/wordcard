// 기기 사이의 기록을 합치는 규칙. 화면이나 저장소와 무관한 순수 함수만 둔다.
//
// 단어장(deck)    : 통째로, 더 나중에 고친 쪽을 남긴다. 삭제도 '고친 것'으로 친다.
// 학습기록(progress): 단어 하나하나를 따로 비교해, 더 나중에 학습한 쪽을 남긴다.
//                    북마크와 칠한 표시는 학습과 별개로 비교한다.
//                    날마다 공부한 단어 수(days)는 큰 쪽을 남긴다.

/** 유반의어(r)와 예문(e)의 세 단계. 나중에 생긴 칸이라 끝낸 것만 남긴다. */
const LATER = ['r1', 'r2', 'r3', 'e1', 'e2', 'e3'];

export const emptyWordProgress = () => ({
  star: false, starAt: 0,
  s1: false, s2: false, s3: false, wrong: 0, at: 0,
});

export function mergeDeck(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (b.editedAt || 0) > (a.editedAt || 0) ? b : a;
}

export function mergeWord(a, b) {
  if (!a) return b;
  if (!b) return a;
  const study = (b.at || 0) > (a.at || 0) ? b : a;
  const star = (b.starAt || 0) > (a.starAt || 0) ? b : a;
  const marked = (b.marksAt || 0) > (a.marksAt || 0) ? b : a;
  return {
    ...(marked.marksAt && { marks: marked.marks, marksAt: marked.marksAt }),
    star: !!star.star, starAt: star.starAt || 0,
    s1: !!study.s1, s2: !!study.s2, s3: !!study.s3,
    ...Object.fromEntries(LATER.filter((k) => study[k]).map((k) => [k, true])),
    wrong: study.wrong || 0, at: study.at || 0,
    // 나중에 생긴 칸이라 예전 기록에는 없다. 없는 것을 채워 넣으면 모든 기록이 바뀐 것으로 보인다.
    ...(study.lv != null && { lv: study.lv, lvAt: study.lvAt || 0 }),
    ...(study.day != null && { day: study.day }),
  };
}

export function mergeProgress(a, b) {
  if (!a) return b;
  if (!b) return a;
  const w = { ...a.w };
  for (const [id, p] of Object.entries(b.w || {})) w[id] = mergeWord(w[id], p);
  const days = { ...a.days };
  for (const [day, n] of Object.entries(b.days || {})) days[day] = Math.max(days[day] || 0, n);
  // 시험 결과는 한 번 남기면 고치지 않으므로 합집합이면 된다.
  return { id: a.id, w, tests: { ...b.tests, ...a.tests }, ...((a.days || b.days) && { days }) };
}

// 폴더도 단어장처럼 나중에 고친 쪽을 남긴다.
export const mergers = { decks: mergeDeck, folders: mergeDeck, progress: mergeProgress };
export const KINDS = Object.keys(mergers);

/** 키 순서와 무관하게 내용이 같은지 비교한다. */
export function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}
