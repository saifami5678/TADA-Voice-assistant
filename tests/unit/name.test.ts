import { describe, expect, test } from 'vitest';
import { afterName } from '../../web/src/lib/name';

/**
 * What the recogniser really wrote when Tada's ten voices, with and without
 * background noise, and at several speeds, called the name.
 */
const CALLS: [string, string[]][] = [
  ['what time is it?', ['Tada, ', 'Ta, ', 'Toa, ', 'Toda, ', 'Tida, ', 'Toama ', 'Ttter, ', 'Todd, ', 'Totter, ', 'Tatada, ', 'Toer, ']],
  ['open the calculator.', ['Hey, Ta to, ', 'Hey, Taa, ', 'Hey, Tata, ', 'Hey, Tata ', 'Hey Tata, ', 'Hey Tata ', 'Hey, Tada, ', 'Hey, Tada ', 'Hy Tuutter ', 'Hy Tutter ', 'Hey, To to ']],
  ['stop.', ['Ta ', 'T to ', 'T us ', 'T a ', 'Ted us ', 'Tie us ', 'Tdder ', 'Tder ']],
  ['今何時ですか？', ['ただ、', 'ただ', 'ねえ、ただ、']],
  ['タイマーを止めて。', ['ただ、', 'ただ']],
  ['電卓を開いて。', ['ただ、', 'ただ', 'ね、ただ', 'ねえ、ただ', 'ねえ、ただ、', '、ただ', 'ねただ', 'だだ、']],
];
describe('hears its name, however it is spelled', () => {
  test.each(CALLS.flatMap(([rest, names]) => names.map((n) => [n + rest, rest])))('%s', (heard, rest) => expect(afterName(heard)).toBe(rest));
  test.each([['Tada.', ''], ['Hey Tada!', ''], ['ただ。', ''], ['ただいま何時ですか？', '今何時ですか？'], ['Ta-da!', ''], ['ただ今日の天気を教えて', '今日の天気を教えて'], ['Tada set a timer', 'set a timer'], ['Tada?', ''], ['ただは何時ですか？', '今何時ですか？']])('%s', (heard, rest) => expect(afterName(heard)).toBe(rest));
});

describe('is not called by ordinary sentences', () => {
  test.each([
    'To be or not to be', 'To stop smoking, what should I do?', 'To open a tin you need a tin opener.', 'Too many cooks', 'Two times three', 'Tea is ready', 'Tie a knot', 'Tied up at work', 'Today is a nice day', 'Total of five and six',
    'Time to go', 'Tell me a joke', 'Take a note', 'Tom is late', 'Team work', 'Ted is my brother', 'Todd can come too', 'Toad in the hole', 'Tomato soup', 'Tidy my room', 'Tutor me in maths', 'Tour guides in Kyoto', 'Tear it up', 'Tar is black', 'Tattoo ideas',
    'Dad is home', 'Did it rain?', 'Do you like tea?', 'Date of the exam', 'Data shows that it works', 'Data science is hard', 'Dear John', 'Die Hard is a film', "Ta's book", 'The tada thing', 'I think the meeting starts at nine.', 'Okay, to open a file, what do I do?',
    'ただいま', 'ただいま。', 'ただいま帰りました。', 'ただし明日は休みです', 'ただの風邪です', 'ただで入れますか？', 'ただ一つの方法は何ですか？', 'ただちに止めて', 'ただただ驚いた', 'ただ眠いだけです', 'まだ何もしていない', 'たたんで',
  ])('%s', (t) => expect(afterName(t)).toBeNull());
});
