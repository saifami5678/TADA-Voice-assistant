import { describe, expect, test } from 'vitest';
import { understand, yesNo, type Command } from '../../web/src/hands/understand';
import { address, searchUrl, site } from '../../web/src/hands/sites';

const brief = (cs: Command[] | null) => cs?.map((c) => {
  const { do: d, ...r } = c as Command & Record<string, unknown>;
  return [d, ...Object.values(r).map((v) => (v && typeof v === 'object' ? (v as { name: string }).name : v)).filter((v) => v !== undefined && v !== null && v !== false)].join('|');
}) ?? null;
const table = (lang: string, rows: [string, string[]][]) => test.each(rows)('%s', (said, want) => expect(brief(understand(said, lang))).toEqual(want));

describe('the web, in English', () => table('en', [
  ['Open YouTube.', ['open|YouTube|YouTube']], ['go to bbc dot com', ['open|bbc dot com|bbc.com']], ['Can you open GitHub for me?', ['open|GitHub|GitHub']],
  ['Search for cheap flights to Tokyo', ['search|cheap flights to Tokyo']], ['search YouTube for lofi music', ['search|lofi music|YouTube']], ['Search for black holes on Wikipedia', ['search|black holes|Wikipedia']],
  ['google how to fold a paper crane', ['search|how to fold a paper crane']], ['Play city pop on YouTube', ['search|city pop|YouTube']],
  ['Open Wikipedia and search for black holes', ['open|Wikipedia|Wikipedia', 'search|black holes|Wikipedia']],
  ['Open Wikipedia, then search for Singapore and then summarize the page', ['open|Wikipedia|Wikipedia', 'search|Singapore|Wikipedia', 'page|summary']],
  ['scroll down', ['scroll|down']], ['Scroll to the bottom of the page', ['scroll|bottom']], ['go back', ['go|back']], ['refresh the page', ['go|reload']],
  ['click sign in', ['click|sign in']], ['Click on the Contact us button', ['click|Contact us']], ['click number twelve', ['click|12']], ['click the first link', ['click|1']], ['show numbers', ['numbers|true']],
  ['type hello world in the search box', ['fill|hello world|search']], ['Type cats and press enter', ['fill|cats', 'enter']], ['press enter', ['enter']],
  ['Summarize this page', ['page|summary']], ["what's this article about?", ['page|summary']], ['read this page to me', ['page|aloud']], ['find refund on this page', ['find-text|refund']],
  ['open this page in my own browser', ['own-browser']], ['close the browser', ['close']],
]));
describe('the laptop, in English', () => table('en', [
  ['Open Notepad', ['open|Notepad']], ['launch the calculator app', ['open|calculator']], ['Open my Downloads folder', ['folder|downloads']], ['open downloads', ['folder|downloads']],
  ['Find my budget spreadsheet', ['find-file|budget spreadsheet']], ['find the file called history essay', ['find-file|history essay']], ['where is report.pdf', ['find-file|report.pdf']],
  ['open the second one', ['open-file|2']], ['Open budget.xlsx', ['open-file|budget.xlsx']], ['summarize report.pdf', ['use-file|report.pdf|summary']], ['read my history essay', ['use-file|history|aloud']],
  ['Save that as shopping ideas', ['save|reply|shopping ideas']], ['save this conversation', ['save|chat']], ['Create a file called plan that says finish the game by Friday', ['save|reply|finish the game by Friday|plan']],
  ['take a screenshot', ['screenshot']], ['How much battery do I have left?', ['status|battery']], ['how much storage is left on my laptop', ['status|storage']], ['copy that', ['copy']],
]));
describe('日本語', () => table('ja', [
  ['ユーチューブを開いて', ['open|ユーチューブ|YouTube']], ['メモ帳を起動して', ['open|メモ帳']], ['ダウンロードフォルダを開いて', ['folder|downloads']], ['ユーチューブで猫の動画を検索して', ['search|猫の動画|YouTube']],
  ['ウィキペディアを開いて、富士山を検索して', ['open|ウィキペディア|Wikipedia', 'search|富士山|Wikipedia']], ['下にスクロールして', ['scroll|down']], ['前のページに戻って', ['go|back']], ['ログインをクリックして', ['click|ログイン']], ['3番を押して', ['click|3']],
  ['このページを要約して', ['page|summary']], ['スクリーンショットを撮って', ['screenshot']], ['バッテリーはどのくらいある？', ['status|battery']], ['この会話を保存して', ['save|chat']], ['検索欄に「天気」と入力して検索して', ['fill|検索|天気|true']],
]));
describe('talk is not a command', () => test.each([
  'Why is the sky blue?', 'Tell me a story', 'Find me a good name for a cat', 'What should I open my speech with?', 'Open up about your feelings', 'Start a story about a fox', 'How does a search engine work?', 'Read me a story', 'I want to go back to Japan someday',
  'What type of music is jazz?', 'Add milk to my list', 'Set a timer for 5 minutes', 'Remember to save money', 'How do batteries work?', 'Run through my plan for tomorrow', 'What is this?', 'Who invented the browser?', 'How much does it cost to play golf?', 'Write a poem in the style of a haiku', 'Look up at the stars with me',
])('%s', (q) => expect(understand(q, 'en')).toBeNull()));
test.each(['富士山について教えて', '今日は疲れた', '本を読んで感想を言うのは楽しい', '店は何時に開く？'])('これは会話: %s', (q) => expect(understand(q, 'ja')).toBeNull());

describe('addresses', () => {
  test.each([['bbc.com', 'https://bbc.com/'], ['https://a.example/x?y=1', 'https://a.example/x?y=1'], ['localhost:4173', 'http://localhost:4173/']])('%s', (s, u) => expect(address(s)).toBe(u));
  test.each(['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi', 'notes.txt', 'hello world', 'https://user:pass@evil.example/'])('refuses %s', (s) => expect(address(s)).toBeNull());
  test('search text is always escaped', () => expect(searchUrl('a&b=c #1', site('youtube'))).toBe('https://www.youtube.com/results?search_query=a%26b%3Dc%20%231'));
});
test.each([['Yes', 'yes'], ['yeah, go ahead', 'yes'], ['はい', 'yes'], ['no thanks', 'no'], ['やめて', 'no'], ['What time is it?', null], ['Yesterday was fun', null], ['Note that down', null]])('yes or no: %s', (t, w) => expect(yesNo(t)).toBe(w));
