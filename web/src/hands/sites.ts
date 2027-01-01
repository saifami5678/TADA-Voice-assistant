/** Places people name instead of spelling out. The second part is how to search there. */
const SITES: Record<string, [url: string, search?: string]> = {
  google: ['https://www.google.com/', 'https://www.google.com/search?q='], bing: ['https://www.bing.com/', 'https://www.bing.com/search?q='],
  duckduckgo: ['https://duckduckgo.com/', 'https://duckduckgo.com/?q='], youtube: ['https://www.youtube.com/', 'https://www.youtube.com/results?search_query='],
  'youtube music': ['https://music.youtube.com/', 'https://music.youtube.com/search?q='], spotify: ['https://open.spotify.com/', 'https://open.spotify.com/search/'],
  wikipedia: ['https://en.wikipedia.org/', 'https://en.wikipedia.org/w/index.php?search='], 'japanese wikipedia': ['https://ja.wikipedia.org/', 'https://ja.wikipedia.org/w/index.php?search='],
  'google maps': ['https://www.google.com/maps', 'https://www.google.com/maps/search/'], maps: ['https://www.google.com/maps', 'https://www.google.com/maps/search/'],
  gmail: ['https://mail.google.com/'], 'google drive': ['https://drive.google.com/'], 'google docs': ['https://docs.google.com/document/'], 'google calendar': ['https://calendar.google.com/'],
  'google translate': ['https://translate.google.com/'], 'google images': ['https://images.google.com/', 'https://www.google.com/search?tbm=isch&q='], 'google news': ['https://news.google.com/', 'https://news.google.com/search?q='],
  github: ['https://github.com/', 'https://github.com/search?q='], 'stack overflow': ['https://stackoverflow.com/', 'https://stackoverflow.com/search?q='], reddit: ['https://www.reddit.com/', 'https://www.reddit.com/search/?q='],
  x: ['https://x.com/', 'https://x.com/search?q='], twitter: ['https://x.com/', 'https://x.com/search?q='], instagram: ['https://www.instagram.com/'], facebook: ['https://www.facebook.com/'], tiktok: ['https://www.tiktok.com/', 'https://www.tiktok.com/search?q='],
  linkedin: ['https://www.linkedin.com/'], whatsapp: ['https://web.whatsapp.com/'], discord: ['https://discord.com/app'], telegram: ['https://web.telegram.org/'], line: ['https://line.me/'], netflix: ['https://www.netflix.com/'], twitch: ['https://www.twitch.tv/', 'https://www.twitch.tv/search?term='],
  amazon: ['https://www.amazon.com/', 'https://www.amazon.com/s?k='], 'amazon japan': ['https://www.amazon.co.jp/', 'https://www.amazon.co.jp/s?k='], shopee: ['https://shopee.sg/', 'https://shopee.sg/search?keyword='], lazada: ['https://www.lazada.sg/', 'https://www.lazada.sg/catalog/?q='], rakuten: ['https://www.rakuten.co.jp/', 'https://search.rakuten.co.jp/search/mall/'],
  yahoo: ['https://www.yahoo.com/', 'https://search.yahoo.com/search?p='], 'yahoo japan': ['https://www.yahoo.co.jp/', 'https://search.yahoo.co.jp/search?p='], niconico: ['https://www.nicovideo.jp/', 'https://www.nicovideo.jp/search/'],
  bbc: ['https://www.bbc.com/', 'https://www.bbc.co.uk/search?q='], 'bbc news': ['https://www.bbc.com/news'], cna: ['https://www.channelnewsasia.com/'], 'straits times': ['https://www.straitstimes.com/'], nhk: ['https://www3.nhk.or.jp/news/'],
  'roblox': ['https://www.roblox.com/', 'https://www.roblox.com/discover/?Keyword='], steam: ['https://store.steampowered.com/', 'https://store.steampowered.com/search/?term='], 'itch': ['https://itch.io/', 'https://itch.io/search?q='], 'khan academy': ['https://www.khanacademy.org/', 'https://www.khanacademy.org/search?page_search_query='],
  note: ['https://note.com/', 'https://note.com/search?q='], claude: ['https://claude.ai/'], chatgpt: ['https://chatgpt.com/'],
};
const ALIAS: Record<string, string> = {
  'you tube': 'youtube', 'git hub': 'github', 'x.com': 'x', 'itch.io': 'itch', 'itch io': 'itch', wiki: 'wikipedia', 'the straits times': 'straits times', 'channel news asia': 'cna', 'google map': 'google maps', 'stackoverflow': 'stack overflow', 'g mail': 'gmail', 'whats app': 'whatsapp',
  グーグル: 'google', ユーチューブ: 'youtube', ウィキペディア: 'japanese wikipedia', ウィキ: 'japanese wikipedia', ヤフー: 'yahoo japan', アマゾン: 'amazon japan', 楽天: 'rakuten', ニコニコ動画: 'niconico', ニコニコ: 'niconico', ツイッター: 'x', エックス: 'x', インスタ: 'instagram', インスタグラム: 'instagram',
  グーグルマップ: 'google maps', 地図: 'google maps', マップ: 'google maps', スポティファイ: 'spotify', ネットフリックス: 'netflix', ジーメール: 'gmail', ギットハブ: 'github', フェイスブック: 'facebook', ティックトック: 'tiktok', ディスコード: 'discord', ロブロックス: 'roblox', スチーム: 'steam', ノート: 'note',
};

const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/^(the|my) /, '').replace(/ (web ?site|website|page|site|app)$/, '').replace(/(のサイト|のページ|のホームページ)$/, '').replace(/[.。!?！？]+$/, '').trim();
const tidyName = (s: string) => ({ youtube: 'YouTube', github: 'GitHub', bbc: 'BBC', cna: 'CNA', nhk: 'NHK', linkedin: 'LinkedIn', tiktok: 'TikTok', chatgpt: 'ChatGPT', whatsapp: 'WhatsApp', duckduckgo: 'DuckDuckGo', 'bbc news': 'BBC News', 'youtube music': 'YouTube Music', 'japanese wikipedia': 'Wikipedia', 'yahoo japan': 'Yahoo! JAPAN', 'amazon japan': 'Amazon.co.jp' })[s] ?? s.replace(/(^| )\w/g, (c) => c.toUpperCase());

export interface Site { name: string; url: string; search?: string }
export function site(said: string): Site | null {
  const k = key(said);
  const name = SITES[k] ? k : ALIAS[k];
  if (name) return { name: tidyName(name), url: SITES[name][0], search: SITES[name][1] };
  const a = address(said);
  return a ? { name: new URL(a).hostname.replace(/^www\./, ''), url: a } : null;
}

/** "bbc dot com", "example.org/page" -> a real address. Only ever http or https. */
export function address(said: string): string | null {
  const t = said.normalize('NFKC').trim().replace(/[。!?！？]+$/, '').replace(/\.$/, '').replace(/\s+(?:dot|ドット)\s+/gi, '.').replace(/\s*(?:slash|スラッシュ)\s*/gi, '/');
  if (/\s/.test(t)) return null;
  const local = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(t);
  if (!local && !/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t)) return null;
  // "notes.txt" is a file, not a place on the web.
  if (!/^https?:/i.test(t) && /\.(txt|pdf|docx?|xlsx?|pptx?|csv|md|png|jpe?g|gif|zip|mp[34]|wav|json|html?|py|js|ts|exe)$/i.test(t)) return null;
  try {
    const u = new URL(/^https?:/i.test(t) ? t : `${local ? 'http' : 'https'}://${t}`);
    return /^https?:$/.test(u.protocol) && !u.username ? u.href : null;
  } catch { return null; }
}

export const searchUrl = (q: string, on?: Site | null): string => `${on?.search ?? 'https://www.google.com/search?q='}${encodeURIComponent(q)}`;
