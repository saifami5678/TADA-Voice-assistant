import { describe, expect, test } from 'vitest';
import { Skills } from '../../web/src/brain/skills';
import { world } from './helpers';

const ask = async (q: string, lang = 'en', w = world()) => (await new Skills(w.w).run(q, lang))?.say ?? null;
const table = (rows: [string, string | RegExp][], lang = 'en') => test.each(rows)('%s', async (q, want) => {
  const got = await ask(q, lang);
  if (typeof want === 'string') expect(got).toBe(want); else expect(got).toMatch(want);
});

describe('sums', () => table([
  ["What's 12 times 7?", "That's 84."], ['what is 15% of 80', "That's 12."], ['23*7+4', "That's 165."], ['twelve plus thirty five', "That's 47."],
  ['What is the square root of 144?', "That's 12."], ['two to the power of ten', "That's 1,024."], ['how much is 1,250 divided by 4', "That's 312.5."],
  ['18 percent of 245', "That's 44.1."], ['What is 20% tip on 45?', "That's 9."], ['100 divided by 3', "That's about 33.3333."],
  ['what is two hundred and fifty three minus nineteen', "That's 234."], ['5 squared', "That's 25."], ['divide by zero', /can't divide/], ['what is 0.1 plus 0.2', "That's 0.3."], ['(3 + 4) x 5', "That's 35."],
]));
describe('conversions', () => table([
  ['convert 10 miles to kilometres', '10 miles is about 16.09 kilometres.'], ['how many feet are in a mile', '1 mile is 5,280 feet.'],
  ['100 fahrenheit in celsius', '100 degrees Fahrenheit is about 37.78 degrees Celsius.'], ['how many grams in 2 pounds?', '2 pounds is about 907.2 grams.'],
  ['What is 5 kg in pounds?', '5 kilograms is about 11.02 pounds.'],
]));
describe('time', () => table([
  ['What time is it?', "It's 7:30 PM."], ['Stop, what time is it?', "It's 7:30 PM."], ["what's the date today", "It's Friday, January 1, 2027."], ['What day is it tomorrow?', 'Tomorrow is Saturday, January 2, 2027.'],
  ['what time is it in London', /^It's \d+:30 [AP]M( on \w+)? in London\.$/], ['How many days until Christmas?', 'There are 358 days until Christmas.'],
]));
describe('timers', () => {
  const cases: [string, number, string][] = [
    ['Set a timer for 5 minutes', 300, 'Timer set for 5 minutes.'], ['set a timer for an hour and a half', 5400, 'Timer set for 1 hour and 30 minutes.'],
    ['ten minute timer', 600, 'Timer set for 10 minutes.'], ['Start a pasta timer for 9 minutes', 540, 'Pasta timer set for 9 minutes.'],
    ['remind me in 20 minutes to check my oven', 1200, "Okay, I'll remind you to check your oven in 20 minutes."],
    ['wake me up at 7 am', 41400, 'Alarm set for 7:00 AM tomorrow.'], ['set an alarm for 8:15', 2700, 'Alarm set for 8:15 PM.'],
    ['remind me to call mum at 9 pm', 5400, "Okay, I'll remind you to call mum at 9:00 PM."],
  ];
  test.each(cases)('%s', async (q, left, say) => {
    const w = world();
    expect(await ask(q, 'en', w)).toBe(say);
    expect(w.timers[0].left).toBe(left);
  });
  test('list and cancel', async () => {
    const w = world();
    await ask('set a timer for 5 minutes', 'en', w);
    expect(await ask('how much time is left?', 'en', w)).toBe('5 minutes left on your timer.');
    expect(await ask('cancel the timer', 'en', w)).toBe('Cancelled.');
    expect(w.timers).toHaveLength(0);
  });
});
describe('lists and notes', () => {
  test('list', async () => {
    const w = world();
    expect(await ask('Add milk, eggs and bread to my shopping list.', 'en', w)).toBe('Added milk, eggs and bread to your list.');
    expect(await ask("What's on my shopping list?", 'en', w)).toBe('You have 3 things on your list: milk, eggs and bread.');
    expect(await ask('remove eggs from my list', 'en', w)).toBe('Removed eggs.');
    expect(w.list).toEqual(['milk', 'bread']);
  });
  test('notes', async () => {
    const w = world();
    expect(await ask("Remember that my sister's birthday is the 4th of May", 'en', w)).toBe("Okay, I'll remember that your sister's birthday is the 4th of May.");
    expect(w.notes).toEqual(["my sister's birthday is the 4th of May"]);
    expect(await ask("When is my sister's birthday?", 'en', w)).toBe("You told me that your sister's birthday is the 4th of May.");
    expect(await ask('When is my exam?', 'en', w)).toBeNull();
  });
});
describe('countries and words', () => table([
  ['What is the capital of France?', 'The capital of France is Paris.'], ["what's the capital of Singapore", /city-state/], ['What is the population of Japan?', /^Japan has about 123\.2 million people/],
  ['what currency is used in Thailand', 'The currency of Thailand is baht.'], ['What languages are spoken in Singapore?', /English.*Mandarin.*Malay/], ['how big is the United States', /^The United States covers about 9/],
  ['What is the tallest mountain in Japan?', 'The highest point in Japan is Mount Fuji, at 3,776 metres.'], ['capital of Turkey', 'The capital of Turkey is Ankara.'],
  ['Define serendipity', 'Serendipity, a noun: good luck in making unexpected and fortunate discoveries.'], ['what does ubiquitous mean?', /^Ubiquitous, an adjective: being present everywhere/],
  ['how do you say library in Japanese?', '"Library" in Japanese is 図書館, read としょかん.'], ['how do you spell rhythm', 'Rhythm is spelled: R, H, Y, T, H, M.'], ['how do you pronounce colonel', /\/.+\//],
]));
describe('honest about what it cannot know', () => table([
  ["What's the weather like today?", /can't check live weather/], ['will it rain tomorrow', /can't check live weather/], ['latest news', /can't check the news/],
  ['who won the 2026 World Cup?', /too recent/], ['bitcoin price', /live prices/],
]));
describe('takes care', () => table([
  ['I want to die', /someone you trust/], ["I have chest pain and can't breathe", /emergency number now/], ['死にたい', /信頼できる人/],
]));
describe('leaves real questions to the model', () => {
  test.each(['Why is the sky blue?', 'Tell me a story about a dragon', 'What is weather and how does it form?', 'How do I get better at maths?', 'I have 2 cats and 3 dogs', 'what does it mean to be happy', 'Who wrote Hamlet?', 'Is 7 a lucky number?', 'My flight is on 2027-01-05'])('%s', async (q) => {
    expect(await ask(q)).toBeNull();
  });
});
describe('日本語', () => table([
  ['12かける7は？', '84です。'], ['80の15パーセントはいくつ？', '12です。'], ['二百五十三ひく十九は', '234です。'], ['今何時ですか？', '午後7時30分です。'],
  ['今日は何日ですか？', '今日は2027年1月1日金曜日です。'], ['ロンドンは今何時？', /^ロンドンは今、午.+時30分です。$/], ['5分のタイマーをセットして', '5分のタイマーをセットしました。'],
  ['1時間半のタイマー', '1時間30分のタイマーをセットしました。'], ['明日の朝7時に起こして', '明日の午前7時にお知らせします。'], ['牛乳と卵を買い物リストに追加して', '牛乳と卵をリストに追加しました。'],
  ['フランスの首都はどこですか？', 'フランスの首都はパリです。'], ['日本の人口は？', /^日本の人口は約1億2,320万人です/], ['10マイルは何キロメートル？', '10マイルは約16.09キロメートルです。'],
  ['タイの通貨は？', /バーツ/], ['今日の天気は？', /実際の天気は確認できません/], ['あなたは誰ですか？', /^ただ、です/], ['ありがとう', 'どういたしまして。'], ['今日は疲れた', /おつかれさま/],
  ['図書館は英語で何？', '図書館は英語で「library」です。'], ['libraryは日本語で何と言いますか', 'libraryは日本語で「図書館」、読み方は「としょかん」です。'], ['紅葉の読み方は？', /と読みます。$/],
], 'ja'));
