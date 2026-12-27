// 영어 단어의 모양 바꾸기. 예문에 들어간 모양(interpreted)을 알아보고, 다른 단어도 같은 모양으로 바꾼다.

/** 불규칙 동사: 원형 → 과거형, 과거분사형(같으면 하나만). 빗금은 둘 다 쓰는 것 */
const IRREGULAR = new Map(`arise arose arisen|awake awoke awoken|bear bore borne/born|beat beat beaten|become became become|begin began begun|bend bent|bet bet|bind bound|bite bit bitten|bleed bled|blow blew blown|break broke broken|breed bred|bring brought|broadcast broadcast|build built|burn burned/burnt|burst burst|buy bought|cast cast|catch caught|choose chose chosen|cling clung|come came come|cost cost|creep crept|cut cut|deal dealt|dig dug|do did done|draw drew drawn|dream dreamed/dreamt|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feed fed|feel felt|fight fought|find found|flee fled|fling flung|fly flew flown|forbid forbade forbidden|forecast forecast|foresee foresaw foreseen|forget forgot forgotten|forgive forgave forgiven|forsake forsook forsaken|freeze froze frozen|get got got/gotten|give gave given|go went gone|grind ground|grow grew grown|hang hung/hanged|have had|hear heard|hide hid hidden|hit hit|hold held|hurt hurt|keep kept|kneel knelt|know knew known|lay laid|lead led|lean leaned/leant|leap leaped/leapt|learn learned/learnt|leave left|lend lent|let let|lie lay lain|light lit/lighted|lose lost|make made|mean meant|meet met|mislead misled|mistake mistook mistaken|misunderstand misunderstood|outgrow outgrew outgrown|overcome overcame overcome|overtake overtook overtaken|overthrow overthrew overthrown|pay paid|prove proved proven/proved|put put|quit quit|read read|rid rid|ride rode ridden|ring rang rung|rise rose risen|run ran run|say said|see saw seen|seek sought|sell sold|send sent|set set|sew sewed sewn/sewed|shake shook shaken|shed shed|shine shone/shined|shoot shot|show showed shown/showed|shrink shrank shrunk|shut shut|sing sang sung|sink sank sunk|sit sat|sleep slept|slide slid|speak spoke spoken|speed sped|spend spent|spin spun|split split|spread spread|spring sprang sprung|stand stood|steal stole stolen|stick stuck|sting stung|strike struck struck/stricken|strive strove striven|swear swore sworn|sweep swept|swell swelled swollen/swelled|swim swam swum|swing swung|take took taken|teach taught|tear tore torn|tell told|think thought|throw threw thrown|tread trod trodden|undergo underwent undergone|understand understood|undertake undertook undertaken|undo undid undone|uphold upheld|upset upset|wake woke woken|wear wore worn|weave wove woven|weep wept|win won|wind wound|withdraw withdrew withdrawn|withhold withheld|withstand withstood|write wrote written`
  .split('|').map((row) => { const [base, past, part = past] = row.split(' '); return [base, { past: past.split('/'), part: part.split('/') }]; }));

/** 불규칙 동사의 과거형과 과거분사형. 규칙 변화를 하는 단어면 비어 있다. */
export const irregularForms = (word) => { const v = IRREGULAR.get(word.toLowerCase()); return v ? [...new Set([...v.past, ...v.part])] : []; };

// 끝 글자를 겹쳐 쓰는 말: 한 음절이거나(stop), 뒤 음절에 힘을 주는 말(occur)
const DOUBLED = /^(?:[^aeiou]*(?:qu)?[aeiou][bdgklmnprt]|(?:ab|ac|ad|com|con|de|dis|ex|for|im|in|oc|o|out|per|pre|pro|re|sub|trans|un|up|a)(?:hor|quit|mit|pel|cur|fer|ter|bel|gret|cut|set|run|bet|trol|stil))$/;
const NOT_DOUBLED = /^(?:suffer|offer|differ|alter|enter|exit|edit|inter)$/;
const stretch = (w) => (DOUBLED.test(w) && !NOT_DOUBLED.test(w) || /^(?:equip|control|patrol)$/.test(w) ? w + w.at(-1) : w);
const SHAPE = {
  s: (w) => (/(?:s|x|z|ch|sh|[^aeiou]o)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`),
  past: (w) => IRREGULAR.get(w)?.past[0] || regular(w),
  part: (w) => IRREGULAR.get(w)?.part[0] || regular(w),
  ing: (w) => (/ie$/.test(w) ? `${w.slice(0, -2)}ying` : /[^eoy]e$/.test(w) ? `${w.slice(0, -1)}ing` : `${stretch(w)}ing`),
  ly: (w) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ily` : /[^aeiou]le$/.test(w) ? `${w.slice(0, -1)}y` : /ic$/.test(w) ? `${w}ally` : `${w}ly`),
};
const regular = (w) => (/e$/.test(w) ? `${w}d` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ied` : `${stretch(w)}ed`);

/** 단어(숙어면 모양이 바뀐 첫 낱말)가 어떤 모양으로 쓰였는지: s, past, part, ing, ly. 원형이거나 알 수 없으면 '' */
export function shapeOf(word, used) {
  const now = used.toLowerCase().split(/\s+/);
  const at = word.toLowerCase().split(/\s+/).findIndex((t, i) => now[i] && t !== now[i]);
  if (at < 0) return '';
  const base = word.toLowerCase().split(/\s+/)[at];
  const form = now[at];
  const v = IRREGULAR.get(base);
  if (v?.past.includes(form)) return 'past';
  if (v?.part.includes(form)) return 'part';
  return /ing$/.test(form) ? 'ing' : /d$/.test(form) ? 'past' : /ly$/.test(form) ? 'ly' : /s$/.test(form) ? 's' : '';
}
/** 단어를 그 모양으로 바꾼다. 숙어는 첫 낱말을 바꾼다. */
export function reshape(word, shape) {
  const [first, ...rest] = word.split(' ');
  return SHAPE[shape] && /^[a-z]+$/.test(first) ? [SHAPE[shape](first), ...rest].join(' ') : word;
}
