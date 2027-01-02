import { describe, expect, test } from 'vitest';
import { Search } from '../../web/src/brain/search';
import { focus, wantsFacts } from '../../web/src/app/prompt';
import { data } from './helpers';

const s = new Search(data('wiki.bin').split('\n'));
/** The right fact has to be in the few sentences the model is given, or it cannot be in the answer. */
describe('the notes handed to the model hold the answer', () => test.each([
  ['How far is the moon?', /384,400/], ['Why is the sea salty?', /rivers carry/], ['How do airplanes fly?', /lift/], ['Who was Lee Kuan Yew?', /first Prime Minister/],
  ['What is the largest planet?', /Jupiter/], ['How many bones are in the human body?', /206/], ['Who was the first person on the moon?', /Neil Armstrong/], ['When did World War 2 end?', /1945/],
  ['What is the tallest mountain in the world?', /Everest/], ['Who invented the telephone?', /Bell/], ['What do pandas eat?', /bamboo/], ['Who painted the Mona Lisa?', /Leonardo/], ['Why is the sky blue?', /scatter/],
  ['Why are sunsets red?', /blue light is scattered away/], ['How do rainbows form?', /raindrops/], ['What causes the seasons?', /tilted/], ['Why are there tides?', /Moon's gravity/], ['What causes thunder?', /shock wave/],
  ['Why do leaves change colour in autumn?', /chlorophyll/], ['Why does ice float?', /less dense/], ['How do ships float?', /buoyancy/], ['How many hearts does an octopus have?', /three hearts/], ['How do bees make honey?', /nectar/],
  ['What is the speed of light?', /299,792/], ['What is the speed of sound?', /343/], ['What is gravity?', /pull between/], ['Why do earthquakes happen?', /plates/], ['Why do onions make you cry?', /gas/],
  ['What is a large language model?', /next word/], ['What is COVID-19?', /coronavirus/], ['What is photosynthesis?', /sunlight/], ['What is the Pythagorean theorem?', /squares?/], ['How many planets are there?', /eight/],
  ['How do volcanoes erupt?', /magma/], ['What is a black hole?', /light/], ['What is the largest ocean?', /Pacific/], ['What is the boiling point of water?', /100/], ['Who discovered penicillin?', /Fleming/],
])('%s', (q, want) => {
  const hits = s.find(q);
  expect(hits[0].score).toBeGreaterThanOrEqual(4);
  expect(`${hits[0].title}: ${focus(hits[0].text, q)}`).toMatch(want);
}));
describe('knows when to look things up', () => {
  test.each(['Why is the sky blue?', 'Tell me about Japan', 'Can you explain gravity?', 'Who was Mozart?', '富士山について教えて', '空はなぜ青いの？'])('yes: %s', (q) => expect(wantsFacts(q)).toBe(true));
  test.each(['How are you?', 'What should I cook tonight?', 'Tell me a joke', 'I feel sad', 'Write a poem about rain', '今日は疲れた', 'おすすめの朝ごはんは？'])('no: %s', (q) => expect(wantsFacts(q)).toBe(false));
});
