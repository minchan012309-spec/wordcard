// 문제 하나를 내고 답을 받는다. 3단계 학습과 테스트가 함께 쓴다.
//
// 답하는 방법은 셋이다: 보기에서 고르기(options), 영어 한 단어 쓰기(answers), 여러 개를 하나씩 채워 쓰기(slots).
import { chime } from '../audio.js';
import { h, icon, speak, prefs, senseList } from '../ui.js';
import { rise, shake, pop } from '../motion.js';
import { checkSpelling, gradeMeaning, gradeWords, makeBlanks, makeChoices, makeParts, makeRelated, meaningParts } from '../quiz.js';
import { firstLetters } from '../exam.js';
import { briefMeaning } from '../word.js';
import { formIn } from '../course.js';
import { button, onButton, settled, bigWord, byMeaning, exampleOf, sentence, blank, inBold, meaning, meanings, posOf, pron } from './board.js';

const SIDE = { syn: '유의어', ant: '반의어' };
/** 보기마다 누르는 키. 숫자를 다 쓰면 그 아랫줄 글자를 쓴다. 한글 자판이어도 눌리게 자판 자리(code)로 찾는다. */
const KEYS = [...'1234567890QWERTYUIOP'];
const optionOf = (e) => (e.ctrlKey || e.metaKey || e.altKey ? -1 : KEYS.findIndex((k) => e.key === k || e.code === `Key${k}`));
/** 폰에서 단추를 눌러도 키보드가 내려갔다 올라오지 않게 초점을 쓰는 칸에 둔다. */
const keepFocus = (e) => e.preventDefault();
const sideName = (side) => h('b', { class: side }, SIDE[side]);
/** 보기가 영어 단어인 문제. note는 답한 뒤에 보여 줄 그 단어의 뜻 */
const wordChoices = (w, pool) => ({ english: true, options: makeChoices(w, pool).map((c) => ({ text: c.word, right: c === w, note: briefMeaning(c) })) });
const filled = (t) => h('b', { class: 'filled' }, t);
const inSentence = (w, ex) => ({ look: sentence(w, ex, blank), solved: () => sentence(w, ex, filled), hidden: true });
/** 유의어·반의어 문제는 단어와 함께 어느 뜻의 것인지 보여 준다. */
const relatedTo = (w, { side, sense }) => ({ look: [bigWord(w), sense ? meaning(sense) : h('p', { class: 'meaning' }, h('span', { class: 'ko' }, briefMeaning(w)))], name: sideName(side), english: true });

/**
 * 유형마다 무엇을 보여 주고 무엇을 답하는지. (단어, 유의어 묶음이나 예문, 오답을 고를 단어들)
 * look 문제, solved 답한 뒤의 문제, name 답할 것의 이름, hidden 답하기 전에는 단어가 안 보이는 문제
 */
const KINDS = {
  choice: (w, _, pool) => ({ look: [bigWord(w), exampleOf(w, inBold)], options: makeParts(w, pool, prefs.know), name: '맞는 뜻' }),
  write: (w) => ({ look: [bigWord(w), exampleOf(w, inBold)], slots: meaningParts(w, prefs.know), grade: (text) => gradeMeaning(w, text, prefs.know), name: '뜻' }),
  word: (w, _, pool) => ({ look: byMeaning(w, false), hidden: true, ...wordChoices(w, pool) }),
  spell: (w) => ({ look: byMeaning(w), hidden: true, answers: [w.word] }),
  listen: (w) => ({ look: h('div', { class: 'listen' }, h('button', { type: 'button', 'aria-label': '다시 듣기' }, icon('sound')), h('p', null, '들리는 단어를 쓰세요')), hidden: true, answers: [w.word] }),
  blank: (w, { ex }, pool) => ({ ...inSentence(w, ex), english: true,
    options: makeBlanks(w, formIn(w, ex), (w.senses.find((s) => s.n === ex.n) || w.senses[0]).pos, pool).map((o) => ({ ...o, note: briefMeaning(o.word) })) }),
  // 원형을 쓴 것은 단어를 떠올린 것이라 틀린 것으로 치지 않고, 문장에 맞게 고쳐 쓰게 한다.
  blankw: (w, { ex }) => ({ ...inSentence(w, ex), answers: [formIn(w, ex)], near: (text) => checkSpelling(w.word, text) && '맞는 단어예요. 문장에 맞는 모양으로 바꿔 쓰세요.' }),
  rel: (w, item, pool) => ({ ...relatedTo(w, item), options: makeRelated(w, item, pool) }),
  relw: (w, item) => ({ ...relatedTo(w, item), slots: item.words, first: true, grade: (text) => gradeWords(item.words, text),
    // 같은 단어의 다른 뜻에 딸린 유의어를 쓴 것은 틀린 것으로 치지 않는다.
    near: (text) => w[item.side].some((r) => checkSpelling(r.w, text)) && `다른 뜻의 ${SIDE[item.side]}예요. 이 뜻의 ${SIDE[item.side]}를 쓰세요.` }),
};

/**
 * @param b 공부 화면의 틀
 * @param question {kind 문제 유형, w 단어, item 유의어 묶음이나 예문}
 * @param pool 오답 보기를 고를 단어들
 * @param learn 3단계 학습이면 참. 힌트를 볼 수 있고, 틀린 영어 단어는 한 번 따라 쓴다.
 * @param quiet 참이면 맞았는지 알려 주지 않고 바로 다음으로 넘어간다.
 * @param onanswer ({ok, hinted, given}) 답한 순간 한 번 부른다. given은 [{text, ok}]. 글을 돌려주면 답 아래에 보여 준다.
 * @param onnext 다음 문제로 넘어갈 때 같은 것을 주며 부른다.
 */
export function ask(b, { kind, w, item = {} }, { pool, learn, quiet, onanswer, onnext }) {
  const q = KINDS[kind](w, item, pool);
  const say = () => speak(w.word, posOf(w), kind === 'listen');
  const base = { question: q.look, word: w };
  let result;        // 답한 결과
  let next = null;   // 답한 뒤에 엔터를 누르면 할 일
  const proceed = () => onnext(result);
  const ring = (ok) => { if (prefs.fx) chime(ok ? 'right' : 'wrong'); };
  /** 답을 넘긴다. 바로 다음 문제로 넘어갔으면 null, 아니면 답 아래에 보여 줄 글 */
  const settle = (ok, given, hinted = false) => {
    result = { ok, given, hinted };
    const note = onanswer(result) || '';
    if (quiet) proceed();
    return quiet ? null : note;
  };
  /** 답한 뒤에는 빈칸을 채운 문장을 보여 준다. */
  const solve = () => { if (q.solved) b.ask.replaceChildren(q.solved()); };
  if (kind === 'listen' || (learn && prefs.sound && !q.hidden)) say();
  (q.options ? choose : q.answers ? write : fill)();

  // ── 고르기 ── 맞는 수만큼 고르면 바로 채점한다.
  function choose() {
    const { options } = q;
    const want = options.filter((o) => o.right).length;
    const picked = new Set();
    let over = false;
    const todo = q.name && (q.english || want > 1) ? h('p', { class: 'todo', role: 'status' }) : null;
    const tell = () => todo?.replaceChildren(...(picked.size ? [h('b', null, `${want - picked.size}개`), ' 더 고르세요'] : [q.name, want > 1 && [' ', h('b', null, `${want}개`)], '를 고르세요'].flat().filter(Boolean)));
    const buttons = options.map((o, i) => h('button', { type: 'button', class: 'choice', 'aria-pressed': want > 1 && 'false', onclick: settled(() => pick(i)) }, h('kbd', null, KEYS[i]), h('span', null, o.text)));
    const pick = (i) => {
      if (over || !options[i]) return;
      if (!picked.delete(i)) picked.add(i);
      if (picked.size === want) { grade(); return; }
      buttons[i].setAttribute('aria-pressed', String(picked.has(i)));
      tell();
    };
    const grade = () => {
      over = true;
      const ok = picked.size === want && [...picked].every((i) => options[i].right);
      if (settle(ok, [...picked].map((i) => ({ text: options[i].text, ok: options[i].right }))) === null) return;
      ring(ok);
      options.forEach((o, i) => mark(buttons[i], o, picked.has(i)));
      if (todo && want > 1) todo.replaceChildren(ok ? '모두 맞혔어요' : `${want}개 가운데 ${[...picked].filter((i) => options[i].right).length}개를 맞혔어요`);
      if (ok) buttons.forEach((x, i) => picked.has(i) && pop(x.lastChild));
      else if (kind === 'choice' && want < 2) {   // 뜻이 하나면 뜻과 예문을 모두 펼친다
        b.show({ mode: 'question missed', move: 0, question: [bigWord(w), senseList(w)], word: w, answer: choices });
        rise(b.ask.querySelectorAll('.sense'), { y: 14 });
      }
      solve();
      buttons.forEach((x) => x.matches('.wrong') && shake(x));
      b.next(proceed, ok ? 0 : null);
    };
    const mark = (x, o, on) => {
      x.disabled = true;
      x.removeAttribute('aria-pressed');
      const [look, text, sign] = o.right ? (on ? ['right', want < 2 && '정답', 'check'] : picked.size && want > 1 ? ['right missing', '이것도 정답이에요'] : ['right', want < 2 && '정답', 'check'])
        : on ? ['wrong', '정답이 아니에요', 'cross'] : ['off'];
      x.classList.add(...look.split(' '));
      if (o.note && !o.right) x.children[1].append(h('small', null, o.note));
      if (text) x.append(h('em', null, text));
      if (sign) x.append(icon(sign));
    };
    const choices = h('div', { class: `choices ${q.english ? 'english' : ''}`, 'data-n': options.length }, buttons);
    tell();
    const giveUp = () => { if (!over) grade(); };
    b.show({
      ...base, mode: `question ${options.length > 4 ? 'many' : ''}`, answer: [todo, choices], actions: [button('모르겠어요', settled(giveUp), 'no', 'Space')],
      keys: (e) => {
        if (optionOf(e) >= 0) pick(optionOf(e));
        else if (e.key === ' ' && !e.repeat && !onButton(e)) { e.preventDefault(); giveUp(); }
      },
    });
  }

  /** 쓰기 문제를 그린다. 입력 칸과 화면 아래의 단추를 한 양식으로 묶는다. */
  function writing(box, above, submit, giveUp) {
    const form = h('form', { id: 'write', onsubmit: (e) => { e.preventDefault(); if (next) next(); else if (box.value()) submit(box.value()); else box.input.focus(); } }, above, box.el);
    b.show({ ...base, mode: 'question', answer: form, actions: [button('모르겠어요', settled(() => next || giveUp()), 'no'), h('button', { class: 'btn primary', form: 'write', onmousedown: keepFocus }, '확인', h('kbd', null, 'Enter'))] });
    b.ask.querySelector('.listen button')?.addEventListener('click', () => { say(); box.input.focus(); });
    box.input.focus();
    return form;
  }
  /** 쓴 것을 채점한 뒤. 맞았으면 키보드가 내려가지 않게 입력 칸을 그대로 두고 잠시 뒤 넘어간다. */
  function finish(form, box, ok, more = 0) {
    solve();
    form.classList.add(ok ? 'right' : 'wrong');
    if (ok) { box.lock(); pop(box.input); } else { box.input.disabled = true; if (box.value()) shake(box.input); }
    next = b.next(proceed, ok ? more : null);
  }

  /** 채점하지 않고 다시 쓰게 한다. */
  const again = (box, message) => { box.tip.textContent = message; shake(box.input); box.input.focus(); box.input.select(); };

  // ── 영어 한 단어 쓰기 ──
  function write() {
    const [answer] = q.answers;
    const box = inputBox({ placeholder: '영어로 쓰세요', label: '영어 단어 입력' });
    const hint = learn && hints(answer, box.input);
    if (hint) box.el.append(hint.el);
    const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
    const heard = (ok) => { if (learn && prefs.sound) say(); else ring(ok); };
    const reveal = (mine, more) => feedback.replaceChildren(...[
      mine ? h('p', { class: 'nope' }, '정답이 아니에요 ', learn && h('s', null, mine)) : h('p', { class: 'mine' }, '정답'),
      h('p', { class: 'answer' }, answer, pron(w)), more && h('p', { class: 'hint' }, more)].filter(Boolean));
    let missed = false;   // 틀려서 정답을 따라 쓰는 중
    const trace = (mine) => { reveal(mine, '한 번 따라 쓰면 다음으로 넘어가요.'); if (mine) shake(box.input); box.trace(answer); };
    const submit = (text) => {
      const ok = q.answers.some((a) => checkSpelling(a, text));
      if (missed) { if (ok) proceed(); else trace(text); return; }
      if (!ok && !quiet && text && q.near?.(text)) { again(box, q.near(text)); return; }
      const hinted = ok && !!hint?.used();
      const note = settle(ok, text ? [{ text, ok }] : [], hinted);
      if (note === null) return;
      heard(ok);
      if (ok) {
        if (note) feedback.replaceChildren(h('p', { class: 'hint' }, note));
        finish(form, box, true, hinted ? 500 : 0);
      } else if (learn) {
        missed = true;
        form.classList.add('missed');
        b.act.querySelector('.no').remove();
        trace(text);
      } else { reveal(text); finish(form, box, false); }
    };
    const form = writing(box, feedback, submit, () => submit(''));
  }

  // ── 하나씩 채워 쓰기 ── 써야 하는 수만큼 빈칸이 있고, 맞게 쓸 때마다 하나씩 찬다.
  function fill() {
    const slots = q.slots.map((text) => ({ text, done: false }));
    const want = slots.length;
    const given = [];
    const one = want < 2 && !q.first;   // 뜻이 하나뿐이면 빈칸 없이 쓴다
    const box = inputBox(quiet && want > 1 ? { ko: !q.english, placeholder: '쉼표로 나눠 모두 쓰세요' }
      : q.english ? { placeholder: want > 1 ? '하나씩 쓰세요' : '영어로 쓰세요' } : { ko: true, placeholder: want > 1 ? '하나씩 쓰세요' : '뜻을 쓰세요' });
    const todo = h('p', { class: 'todo', role: 'status' });
    const list = h('ul', { class: 'slots', 'aria-label': '쓴 것' }, slots.map((s) => h('li', null, q.first && [firstLetters(s.text)[0], blank()])));
    const tell = () => {
      const left = slots.filter((s) => !s.done).length;
      todo.replaceChildren(...(left < want ? [h('b', null, `${left}개`), ' 더 쓰세요'] : [q.name, want > 1 && [' ', h('b', null, `${want}개`)], '를 쓰세요'].flat().filter(Boolean)));
    };
    const put = (i, cls) => { list.children[i].className = cls; list.children[i].replaceChildren(slots[i].text, cls === 'done' ? icon('check') : ''); pop(list.children[i]); };
    const submit = (text) => {
      const got = q.grade(text);
      const fresh = got.slots.flatMap((s, i) => (s.done && !slots[i].done ? [i] : []));
      if (quiet) { settle(got.ok, [{ text, ok: got.ok }]); return; }
      if (got.wrong.length === 1 && got.wrong[0] === text.trim() && q.near?.(text)) { again(box, q.near(text)); return; }
      if (!fresh.length && !got.wrong.length) { again(box, '이미 썼어요. 다른 것을 쓰세요.'); return; }
      for (const i of fresh) { slots[i] = got.slots[i]; put(i, 'done'); given.push({ text: slots[i].text, ok: true }); }
      if (got.wrong.length) { given.push(...got.wrong.map((t) => ({ text: t, ok: false }))); box.input.value = got.wrong.join(', '); end(false); return; }
      if (slots.every((s) => s.done)) { end(true); return; }
      ring(true);
      box.clear();
      tell();
    };
    const end = (ok) => {
      if (settle(ok, given) === null) return;
      ring(ok);
      const hit = slots.filter((s) => s.done).length;
      slots.forEach((s, i) => { if (!s.done) put(i, 'missing'); });
      todo.replaceChildren(ok ? (want > 1 ? '모두 맞혔어요' : '정답이에요') : given.some((g) => !g.ok) ? h('span', { class: 'nope' }, '정답이 아니에요') : hit ? `${want}개 가운데 ${hit}개를 썼어요` : '정답');
      if (one) {
        // 하나만 써도 되는 설정이거나 쓴 말이 조금 다르면 뜻을 모두 보여 준다.
        if (!ok || w.senses.map((s) => s.ko).join() !== box.value()) box.el.before(h('div', { class: 'also' }, meanings(w)));
        rise(form.querySelectorAll('.also'));
      }
      finish(form, box, ok, one ? 400 : 200);
      if (!ok && !box.value()) box.el.hidden = true;
      if (one) todo.hidden = ok;
    };
    tell();
    todo.hidden = one;
    const form = writing(box, [todo, !one && (q.first || !quiet) && list], submit, () => end(false));
  }
}

// ── 쓰는 칸 ──

const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;
/** 글 한 줄을 쓰는 칸. 몇 글자인지는 알려 주지 않는다. ko가 아니면 영어를 쓰는 칸이다. */
function inputBox({ ko, placeholder, label = placeholder }) {
  const input = h('input', { type: 'text', class: 'spell', lang: ko ? 'ko' : 'en', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder, 'aria-label': label });
  const tip = h('p', { class: 'hint', role: 'status' });
  let typing = false;     // 한글을 조합하는 중
  let emptied = false;    // 조합하는 중에 비웠다. 조합이 끝나며 마지막 글자가 되살아나면 다시 비운다
  input.addEventListener('compositionstart', () => { typing = true; });
  input.addEventListener('compositionend', () => { typing = false; if (emptied) input.value = ''; emptied = false; });
  input.addEventListener('input', () => { tip.textContent = !ko && HANGUL.test(input.value) ? '한글로 입력되고 있어요. 한/영 키를 눌러 주세요.' : ''; });
  return {
    input, tip, el: h('div', { class: 'spell-box' }, input, tip), value: () => input.value.trim(),
    clear() { input.value = ''; emptied = typing; input.focus(); },
    /** 더 쓰지 못하게 하되, 폰의 키보드가 내려가지 않게 초점은 남긴다. 엔터는 다음으로 넘어가야 하니 막지 않는다. */
    lock() { input.addEventListener('beforeinput', (e) => { if (e.inputType !== 'insertLineBreak') e.preventDefault(); }); },
    /** 정답을 흐리게 깔아 따라 쓰게 한다. */
    trace(answer) { input.value = ''; input.placeholder = answer; input.focus(); },
  };
}

/** 누를 때마다 앞 글자를 하나씩, 세 번까지 알려 주는 힌트 */
function hints(answer, input) {
  const most = Math.min(3, answer.length - 1);
  if (most < 1) return null;
  let used = 0;
  const clue = h('p', { class: 'clue', role: 'status' });
  const more = h('button', { class: 'btn small', type: 'button', onmousedown: keepFocus, onclick: () => {
    used++;
    clue.replaceChildren('앞 글자 ', h('b', null, answer.slice(0, used)));
    label();
    rise([clue], { y: 10 });
    input.focus();
  } });
  const label = () => { more.disabled = used >= most; more.replaceChildren(more.disabled ? '힌트를 다 봤어요' : `힌트 ${used ? '더 ' : ''}보기`, more.disabled ? '' : h('small', null, `${most - used}번 남음`)); };
  label();
  return { el: h('div', { class: 'hints' }, clue, more), used: () => used };
}
