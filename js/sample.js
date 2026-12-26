// 둘러보기용 단어장. 예문은 이 앱을 위해 직접 쓴 문장이다.
import { emptyWord, parseSenses, parseRelated, parseExamples } from './word.js';

const w = (word, level, meaning, syn, ant, en = '', ko = '') => ({
  ...emptyWord(), word, level, group: 'Day 01',
  senses: parseSenses(meaning), syn: parseRelated(syn).syn, ant: parseRelated(ant, 'ant').ant, ex: parseExamples(en, ko),
});
export const sampleName = '둘러보기 단어장';
export const sampleWords = [
  w('abandon', 3, 'ⓥ 1 버리다, 떠나다\n2 포기하다, 단념하다', '[1] desert, leave\n[2] give up', '[2] continue (계속하다)',
    '[1] They abandoned the old boat on the beach.\n[2] She never abandoned her plan to study music.',
    '[1] 그들은 낡은 배를 해변에 버려두었다.\n[2] 그녀는 음악을 공부하려는 계획을 결코 포기하지 않았다.'),
  w('brief', 2, 'ⓐ 짧은, 간단한', 'short, concise', 'lengthy (장황한)', 'He gave a brief answer and sat down.', '그는 짧게 대답하고 자리에 앉았다.'),
  w('generous', 2, 'ⓐ 너그러운, 후한', 'giving', 'stingy (인색한)', 'Our neighbor is generous with her time.', '우리 이웃은 자기 시간을 아낌없이 내준다.'),
  w('reveal', 3, 'ⓥ 드러내다, 밝히다', 'disclose, uncover', 'hide (숨기다), conceal (감추다)', 'The curtain opened to reveal a tiny stage.', '커튼이 열리며 아주 작은 무대가 드러났다.'),
  w('ancient', 2, 'ⓐ 고대의, 아주 오래된', '', 'modern (현대의)', 'We walked along an ancient stone wall.', '우리는 오래된 돌담을 따라 걸었다.'),
  w('look forward to', 1, 'phr ~을 기대하다, 고대하다', 'anticipate', '', 'I look forward to seeing you next week.', '다음 주에 너를 만나기를 기대하고 있어.'),
  w('scarce', 2, 'ⓐ 부족한, 드문', 'rare, insufficient', 'plentiful (풍부한), abundant (많은, 풍부한)', 'Clean water was scarce during the summer.', '여름 동안 깨끗한 물이 부족했다.'),
  w('persuade', 3, 'ⓥ 설득하다', 'convince', 'dissuade (단념시키다)', 'I persuaded my brother to join the club.', '나는 동생을 설득해서 동아리에 들게 했다.'),
  w('decline', 3, 'ⓥ 1 줄어들다, 감소하다\n2 거절하다', '[1] decrease, diminish\n[2] refuse, turn down', '[1] increase (증가하다)\n[2] accept (받아들이다)',
    '[1] The number of visitors declined last winter.\n[2] She politely declined our invitation.',
    '[1] 지난겨울에 방문객 수가 줄었다.\n[2] 그녀는 우리의 초대를 정중히 거절했다.'),
  w('take after', 1, 'phr ~을 닮다', 'resemble', '', 'She takes after her grandmother.', '그녀는 할머니를 닮았다.'),
  w('fragile', 2, 'ⓐ 깨지기 쉬운, 연약한', 'delicate, breakable', 'sturdy (튼튼한)', 'Please carry the fragile box with both hands.', '깨지기 쉬운 상자는 두 손으로 옮겨 주세요.'),
  w('meanwhile', 1, 'ad 그동안에, 한편', '', ''),
];
