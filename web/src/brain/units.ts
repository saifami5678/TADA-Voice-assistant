import { digits, kanjiDigits, pretty } from './math';

/** factor turns one unit into the base unit of its kind. */
interface Unit { kind: string; factor: number; en: string; ens: string; ja: string; names: string[] }
const u = (kind: string, factor: number, en: string, ens: string, ja: string, ...names: string[]): Unit =>
  ({ kind, factor, en, ens, ja, names: [en, ens, ja, ...names] });

const UNITS: Unit[] = [
  u('length', 0.001, 'millimetre', 'millimetres', 'ミリメートル', 'mm', 'millimeter', 'millimeters', 'ミリ'),
  u('length', 0.01, 'centimetre', 'centimetres', 'センチメートル', 'cm', 'centimeter', 'centimeters', 'センチ'),
  u('length', 1, 'metre', 'metres', 'メートル', 'm', 'meter', 'meters'),
  u('length', 1000, 'kilometre', 'kilometres', 'キロメートル', 'km', 'kms', 'kilometer', 'kilometers'),
  u('length', 0.0254, 'inch', 'inches', 'インチ', 'in'),
  u('length', 0.3048, 'foot', 'feet', 'フィート', 'ft'),
  u('length', 0.9144, 'yard', 'yards', 'ヤード', 'yd'),
  u('length', 1609.344, 'mile', 'miles', 'マイル', 'mi'),
  u('mass', 0.001, 'gram', 'grams', 'グラム', 'g'),
  u('mass', 1, 'kilogram', 'kilograms', 'キログラム', 'kg', 'kgs', 'kilo', 'kilos'),
  u('mass', 1000, 'tonne', 'tonnes', 'トン', 'metric ton', 'metric tons', 'ton', 'tons'),
  u('mass', 0.45359237, 'pound', 'pounds', 'ポンド', 'lb', 'lbs'),
  u('mass', 0.028349523125, 'ounce', 'ounces', 'オンス', 'oz'),
  u('mass', 6.35029318, 'stone', 'stone', 'ストーン'),
  u('volume', 0.001, 'millilitre', 'millilitres', 'ミリリットル', 'ml', 'milliliter', 'milliliters'),
  u('volume', 1, 'litre', 'litres', 'リットル', 'l', 'liter', 'liters'),
  u('volume', 0.2365882365, 'cup', 'cups', 'カップ'),
  u('volume', 0.01478676478, 'tablespoon', 'tablespoons', '大さじ', 'tbsp'),
  u('volume', 0.00492892159, 'teaspoon', 'teaspoons', '小さじ', 'tsp'),
  u('volume', 3.785411784, 'gallon', 'gallons', 'ガロン', 'gal'),
  u('volume', 0.473176473, 'pint', 'pints', 'パイント'),
  u('speed', 1 / 3.6, 'kilometre per hour', 'kilometres per hour', 'キロメートル毎時', 'km/h', 'kmh', 'kph', 'kilometers per hour', 'kilometer per hour'),
  u('speed', 0.44704, 'mile per hour', 'miles per hour', 'マイル毎時', 'mph'),
  u('speed', 1, 'metre per second', 'metres per second', 'メートル毎秒', 'm/s', 'meters per second'),
  u('speed', 0.514444, 'knot', 'knots', 'ノット'),
  u('area', 1, 'square metre', 'square metres', '平方メートル', 'sqm', 'square meter', 'square meters', 'm2'),
  u('area', 0.09290304, 'square foot', 'square feet', '平方フィート', 'sq ft', 'sqft'),
  u('area', 10000, 'hectare', 'hectares', 'ヘクタール'),
  u('area', 4046.8564224, 'acre', 'acres', 'エーカー'),
  u('time', 1, 'second', 'seconds', '秒', 'sec', 'secs'), u('time', 60, 'minute', 'minutes', '分', 'min', 'mins'),
  u('time', 3600, 'hour', 'hours', '時間', 'hr', 'hrs'), u('time', 86400, 'day', 'days', '日'), u('time', 604800, 'week', 'weeks', '週間'),
  u('time', 31557600, 'year', 'years', '年'),
  u('data', 1, 'megabyte', 'megabytes', 'メガバイト', 'mb'), u('data', 1000, 'gigabyte', 'gigabytes', 'ギガバイト', 'gb'), u('data', 1e6, 'terabyte', 'terabytes', 'テラバイト', 'tb'),
  u('temp', 1, 'degree Celsius', 'degrees Celsius', '度（摂氏）', 'celsius', 'c', '°c', 'centigrade', 'degrees centigrade', 'degrees c', '摂氏'),
  u('temp', 1, 'degree Fahrenheit', 'degrees Fahrenheit', '度（華氏）', 'fahrenheit', 'f', '°f', 'degrees f', '華氏'),
  u('temp', 1, 'kelvin', 'kelvin', 'ケルビン'),
];
const byName = new Map(UNITS.flatMap((x) => x.names.map((n) => [n.toLowerCase(), x] as const)));
byName.set('キロ', byName.get('キログラム')!);
const names = [...byName.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');
const EN1 = new RegExp(`(-?\\d[\\d,.]*|\\ban?\\b|\\bone\\b)\\s*(${names})\\s+(?:is\\s+)?(?:to|in|into|as|equals?)\\s+(?:how many\\s+)?(${names})[\\s?.!]*$`, 'i');
const EN2 = new RegExp(`how (?:many|much)\\s+(${names})\\s+(?:is|are|in|make|makes|equals?)(?:\\s+(?:there\\s+)?(?:in))?\\s+(-?\\d[\\d,.]*|an?|one)\\s*(${names})[\\s?.!]*$`, 'i');
const JA1 = new RegExp(`(-?\\d[\\d,.]*)\\s*(${names})(?:は|って|を|、)*\\s*(?:何|なん)?\\s*(${names})`, 'i');
const JAT = /(摂氏|華氏)\s*(-?\d[\d.]*)\s*度(?:は|って|を)*\s*(摂氏|華氏)/;

const celsius = (v: number, from: Unit) => (from.en.includes('Cel') ? v : from.en.includes('Fah') ? ((v - 32) * 5) / 9 : v - 273.15);
const fromCelsius = (v: number, to: Unit) => (to.en.includes('Cel') ? v : to.en.includes('Fah') ? (v * 9) / 5 + 32 : v + 273.15);

export function convert(text: string): { en: string; ja: string } | null {
  const ja = /[\u3040-\u9fff]/.test(text);
  const t = ja ? kanjiDigits(text) : digits(text);
  let m = ja ? null : EN1.exec(t);
  let q: string; let a: Unit | undefined; let b: Unit | undefined;
  if (m) { q = m[1]; a = byName.get(m[2].toLowerCase()); b = byName.get(m[3].toLowerCase()); }
  else if (!ja && (m = EN2.exec(t))) { q = m[2]; a = byName.get(m[3].toLowerCase()); b = byName.get(m[1].toLowerCase()); }
  else if (ja && (m = JAT.exec(t))) { q = m[2]; a = byName.get(m[1]); b = byName.get(m[3]); }
  else if (ja && (m = JA1.exec(t)) && /何|なん|換算|変換|直/.test(t)) { q = m[1]; a = byName.get(m[2].toLowerCase()); b = byName.get(m[3].toLowerCase()); }
  else return null;
  if (!a || !b || a === b) return null;
  // "a minute in hours" is fine, "5 in" the preposition is caught by needing two units.
  if (a.kind !== b.kind) return null;
  const v = /^(an?|one)$/i.test(q) ? 1 : Number(q.replace(/,(?=\d{3})/g, '').replace(/[.,]$/, ''));
  if (!Number.isFinite(v)) return null;
  const r = a.kind === 'temp' ? fromCelsius(celsius(v, a), b) : (v * a.factor) / b.factor;
  const shown = Math.abs(r) >= 100 ? Math.round(r * 10) / 10 : Number(r.toPrecision(4));
  const exact = Math.abs(shown - r) < 1e-9;
  const n = pretty(shown);
  return {
    en: `${pretty(v)} ${v === 1 ? a.en : a.ens} is ${exact ? '' : 'about '}${n} ${shown === 1 ? b.en : b.ens}.`,
    ja: `${pretty(v)}${a.ja}は${exact ? '' : '約'}${n}${b.ja}です。`,
  };
}
