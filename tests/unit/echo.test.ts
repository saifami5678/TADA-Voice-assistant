import { expect, test } from 'vitest';
import { echoes } from '../../web/src/lib/echo';
const page = 'The Great Fire of London began in a bakery. Open the door and click the red button to buy a ticket.';
test('our own voice is recognised, even when misheard a little', () => {
  expect(echoes('open the door and click the red button', page)).toBe(true);
  expect(echoes('great fire of london began in a bakry', page)).toBe(true);
  expect(echoes('日本で一番高い山です', '富士山は、日本で一番高い山です。高さは3776メートルあります。')).toBe(true);
});
test('a person talking over it is not', () => {
  expect(echoes('stop', page)).toBe(false);
  expect(echoes('when was that fire', page)).toBe(false);
  expect(echoes('scroll down please', page)).toBe(false);
  expect(echoes('それはいつのことですか', '富士山は、日本で一番高い山です。')).toBe(false);
});
