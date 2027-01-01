import type { Country, Knowledge } from './knowledge';

/** Places people ask the time for that are not time zone names themselves. */
const CITY_ZONE: Record<string, string> = {
  japan: 'Asia/Tokyo', osaka: 'Asia/Tokyo', kyoto: 'Asia/Tokyo', korea: 'Asia/Seoul', 'south korea': 'Asia/Seoul', china: 'Asia/Shanghai',
  beijing: 'Asia/Shanghai', shenzhen: 'Asia/Shanghai', india: 'Asia/Kolkata', delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', mumbai: 'Asia/Kolkata',
  malaysia: 'Asia/Kuala_Lumpur', thailand: 'Asia/Bangkok', vietnam: 'Asia/Ho_Chi_Minh', hanoi: 'Asia/Ho_Chi_Minh', philippines: 'Asia/Manila', bali: 'Asia/Makassar',
  uk: 'Europe/London', england: 'Europe/London', britain: 'Europe/London', 'united kingdom': 'Europe/London', france: 'Europe/Paris', germany: 'Europe/Berlin',
  italy: 'Europe/Rome', spain: 'Europe/Madrid', munich: 'Europe/Berlin', barcelona: 'Europe/Madrid', milan: 'Europe/Rome', switzerland: 'Europe/Zurich',
  california: 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', 'las vegas': 'America/Los_Angeles', boston: 'America/New_York',
  washington: 'America/New_York', miami: 'America/New_York', texas: 'America/Chicago', houston: 'America/Chicago', dallas: 'America/Chicago',
  dubai: 'Asia/Dubai', uae: 'Asia/Dubai', 'abu dhabi': 'Asia/Dubai', canberra: 'Australia/Sydney', 'new zealand': 'Pacific/Auckland', wellington: 'Pacific/Auckland', hawaii: 'Pacific/Honolulu',
  'rio de janeiro': 'America/Sao_Paulo', egypt: 'Africa/Cairo', kenya: 'Africa/Nairobi', nigeria: 'Africa/Lagos', 'cape town': 'Africa/Johannesburg',
};
const JA_ZONE: Record<string, [string, string]> = {
  東京: ['Asia/Tokyo', '東京'], 日本: ['Asia/Tokyo', '日本'], シンガポール: ['Asia/Singapore', 'シンガポール'], ロンドン: ['Europe/London', 'ロンドン'], イギリス: ['Europe/London', 'イギリス'],
  ニューヨーク: ['America/New_York', 'ニューヨーク'], ロサンゼルス: ['America/Los_Angeles', 'ロサンゼルス'], パリ: ['Europe/Paris', 'パリ'], フランス: ['Europe/Paris', 'フランス'],
  ドイツ: ['Europe/Berlin', 'ドイツ'], 北京: ['Asia/Shanghai', '北京'], 中国: ['Asia/Shanghai', '中国'], 上海: ['Asia/Shanghai', '上海'], 香港: ['Asia/Hong_Kong', '香港'], ソウル: ['Asia/Seoul', 'ソウル'],
  韓国: ['Asia/Seoul', '韓国'], 台湾: ['Asia/Taipei', '台湾'], シドニー: ['Australia/Sydney', 'シドニー'], ハワイ: ['Pacific/Honolulu', 'ハワイ'], バンコク: ['Asia/Bangkok', 'バンコク'],
  クアラルンプール: ['Asia/Kuala_Lumpur', 'クアラルンプール'], ジャカルタ: ['Asia/Jakarta', 'ジャカルタ'], インド: ['Asia/Kolkata', 'インド'], ドバイ: ['Asia/Dubai', 'ドバイ'],
};

export function zoneFor(place: string): { zone: string; name: string } | null {
  if (JA_ZONE[place]) return { zone: JA_ZONE[place][0], name: JA_ZONE[place][1] };
  const p = place.toLowerCase().replace(/^the /, '').replace(/[?.!,]/g, '').trim();
  const name = p.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()).replace(/^(Uk|Uae|Usa)$/, (c) => c.toUpperCase());
  if (CITY_ZONE[p]) return { zone: CITY_ZONE[p], name };
  const zone = Intl.supportedValuesOf('timeZone').find((z) => z.split('/').at(-1)!.replaceAll('_', ' ').toLowerCase() === p);
  return zone ? { zone, name } : null;
}

const ALIAS: Record<string, string> = {
  usa: 'United States', us: 'United States', 'u.s.': 'United States', america: 'United States', 'united states of america': 'United States', uk: 'United Kingdom',
  england: 'United Kingdom', britain: 'United Kingdom', 'great britain': 'United Kingdom', 'south korea': 'South Korea', 'north korea': 'North Korea', korea: 'South Korea',
  turkey: 'Turkey (Turkiye)', turkiye: 'Turkey (Turkiye)', holland: 'Netherlands', 'the netherlands': 'Netherlands', uae: 'United Arab Emirates', burma: 'Burma', myanmar: 'Burma',
  'czech republic': 'Czechia', 'ivory coast': "Cote d'Ivoire", 'cape verde': 'Cabo Verde', swaziland: 'Eswatini', gambia: 'The Gambia', bahamas: 'The Bahamas',
  'east timor': 'Timor-Leste', 'democratic republic of the congo': 'DRC', vatican: 'Holy See', 'vatican city': 'Holy See',
};
const plainName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the /, '').replace(/[?.!,]+$/, '').trim();

const JA_CAPITAL: Record<string, string> = {
  Japan: '東京', Singapore: 'シンガポール', China: '北京', 'South Korea': 'ソウル', 'North Korea': '平壌', Taiwan: '台北', Thailand: 'バンコク', Malaysia: 'クアラルンプール', Indonesia: 'ジャカルタ',
  Philippines: 'マニラ', Vietnam: 'ハノイ', India: 'ニューデリー', France: 'パリ', Germany: 'ベルリン', Italy: 'ローマ', Spain: 'マドリード', Portugal: 'リスボン', 'United Kingdom': 'ロンドン', Ireland: 'ダブリン',
  Netherlands: 'アムステルダム', Belgium: 'ブリュッセル', Switzerland: 'ベルン', Austria: 'ウィーン', Sweden: 'ストックホルム', Norway: 'オスロ', Denmark: 'コペンハーゲン', Finland: 'ヘルシンキ', Poland: 'ワルシャワ',
  Greece: 'アテネ', Russia: 'モスクワ', Ukraine: 'キーウ', 'United States': 'ワシントンD.C.', Canada: 'オタワ', Mexico: 'メキシコシティ', Brazil: 'ブラジリア', Argentina: 'ブエノスアイレス', Chile: 'サンティアゴ', Peru: 'リマ',
  Australia: 'キャンベラ', 'New Zealand': 'ウェリントン', Egypt: 'カイロ', 'South Africa': 'プレトリア', Kenya: 'ナイロビ', Nigeria: 'アブジャ', Morocco: 'ラバト', 'Saudi Arabia': 'リヤド', 'United Arab Emirates': 'アブダビ',
  Iran: 'テヘラン', Iraq: 'バグダッド', Mongolia: 'ウランバートル', Nepal: 'カトマンズ', Cambodia: 'プノンペン', Laos: 'ビエンチャン', Hungary: 'ブダペスト', Czechia: 'プラハ', Iceland: 'レイキャビク', Cuba: 'ハバナ',
};

export class Places {
  private list?: Promise<Map<string, Country>>;
  private ja?: Map<string, string>;
  constructor(private readonly knowledge: Pick<Knowledge, 'countries'>) {}

  private all() {
    this.list ??= this.knowledge.countries().then((cs) => new Map(cs.map((c) => [plainName(c.n), c])));
    return this.list;
  }
  async find(name: string): Promise<Country | null> {
    const all = await this.all();
    const p = plainName(name);
    const alias = ALIAS[p];
    if (all.has(p)) return all.get(p)!;
    if (!alias) return null;
    const want = plainName(alias);
    return all.get(want) ?? [...all.values()].find((c) => plainName(c.n).startsWith(want.split(' (')[0])) ?? null;
  }
  /** フランス -> France, using the country names every browser already knows. */
  async findJapanese(name: string): Promise<Country | null> {
    if (!this.ja) {
      this.ja = new Map([['アメリカ', 'United States'], ['イギリス', 'United Kingdom'], ['韓国', 'South Korea'], ['北朝鮮', 'North Korea'], ['中国', 'China'], ['台湾', 'Taiwan'], ['ロシア', 'Russia']]);
      const ja = new Intl.DisplayNames('ja', { type: 'region', fallback: 'none' });
      const en = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
      for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
        const code = String.fromCharCode(a, b);
        const j = ja.of(code); const e = en.of(code);
        if (j && e && !this.ja.has(j)) this.ja.set(j, e);
      }
    }
    const e = this.ja.get(name.trim());
    return e ? this.find(e) : null;
  }
  static capitalInJapanese(c: Country): string { return JA_CAPITAL[c.n] ?? c.capital ?? ''; }
}
