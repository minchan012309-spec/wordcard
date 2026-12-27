// 무엇을(단어, 유반의어, 예문) 어떤 단계(암기, 리콜, 스펠)로 공부하는지. 단어장 화면과 학습 화면이 같은 기준을 쓴다.
//
// 단계의 이름은 s1(단어 암기), r2(유반의어 리콜), e3(예문 스펠)처럼 쓴다. 학습 기록에도 이 이름으로 남는다.
import { headwordPattern } from './importer.js';
import { relationsOf } from './quiz.js';

const STAGES = ['암기', '리콜', '스펠'];
/** 예문은 빈칸에 들어갈 말을 고를지(객관식) 쓸지(주관식) 고르는 것이라 단계 이름도 그렇게 부른다. */
export const stagesOf = (what) => (what === 'e' ? ['암기', '객관식', '주관식'] : STAGES);

/** 표제어가 들어 있는 예문. 빈칸 문제는 이런 예문으로만 낼 수 있다. */
export function usedIn(w) {
  const re = headwordPattern(w.word);
  return re ? w.ex.filter((e) => re.test(e.en)) : [];
}
/** 예문에 들어간 모양 그대로의 표제어 (interpret → interpreted). 문장 첫머리의 대문자는 되돌린다. */
export function formIn(w, ex) {
  const [form] = headwordPattern(w.word).exec(ex.en);
  return /^[A-Z]/.test(w.word) ? form : form[0].toLowerCase() + form.slice(1);
}

/** items(단어, 단계)는 그 단어에서 나오는 문제들. 하나도 없는 단어는 그 단계에서 세지 않는다. */
export const SUBJECTS = {
  s: { name: '단어', items: () => [{}] },
  r: { name: '유반의어', items: (w, no) => (no === 1 ? relationsOf(w).slice(0, 1) : relationsOf(w)) },
  e: { name: '예문', items: (w) => usedIn(w).map((ex) => ({ ex })) },
};
export const wordsFor = (words, what, no) => words.filter((w) => SUBJECTS[what].items(w, no).length);
/** 이 단어들로 공부할 수 있는 것 */
export const subjectsIn = (words) => Object.keys(SUBJECTS).filter((what) => wordsFor(words, what, 1).length);

/** 학습 화면의 주소. at은 몇 번째 구간인지, 없으면 아직 안 끝낸 구간부터 한다. */
export const learnPath = (id, what, no, at) => `/d/${id}/learn/${what === 's' ? '' : what}${no}${at ? `/${at}` : ''}`;
