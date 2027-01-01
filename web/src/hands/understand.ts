/**
 * Turns what a person says into exact commands. This is plain pattern matching
 * on purpose: the language model never decides to act, so nothing it reads on a
 * page or in a file can make Tada do anything.
 */
import { site, type Site } from './sites';
import { digits, kanjiDigits } from '../brain/math';

export type Command =
  | { do: 'open'; name: string; site: Site | null }
  | { do: 'search'; q: string; on: Site | null }
  | { do: 'folder'; name: FolderName }
  | { do: 'find-file'; q: string }
  | { do: 'open-file'; q?: string; n?: number }
  | { do: 'use-file'; q?: string; n?: number; how: 'aloud' | 'summary' }
  | { do: 'save'; what: 'reply' | 'chat' | 'page'; text?: string; name?: string }
  | { do: 'page'; how: 'aloud' | 'summary' }
  | { do: 'click'; label?: string; n?: number }
  | { do: 'fill'; text: string; field?: string; enter: boolean }
  | { do: 'enter' }
  | { do: 'scroll'; to: 'down' | 'up' | 'top' | 'bottom' }
  | { do: 'go'; to: 'back' | 'forward' | 'reload' }
  | { do: 'find-text'; q: string }
  | { do: 'numbers'; on: boolean }
  | { do: 'close' }
  | { do: 'own-browser' }
  | { do: 'screenshot' }
  | { do: 'status'; what: 'battery' | 'storage' | 'memory' }
  | { do: 'copy' };
export type FolderName = 'downloads' | 'documents' | 'desktop' | 'pictures' | 'music' | 'videos' | 'home';

const end = (s: string) => s.replace(/[\s.!?。！？、,]+$/u, '').trim();
const bare = (s: string) => end(s).replace(/^["'“「『]+|["'”」』]+$/gu, '').trim();
const FOLDERS: [RegExp, FolderName][] = [[/^downloads?$|^ダウンロード/i, 'downloads'], [/^(my )?documents?$|^(ドキュメント|書類)/i, 'documents'], [/^desktop$|^デスクトップ/i, 'desktop'], [/^(pictures?|photos?|images?)$|^(ピクチャ|写真|画像)/i, 'pictures'], [/^music$|^(ミュージック|音楽)/i, 'music'], [/^(videos?|movies?)$|^(ビデオ|動画)/i, 'videos'], [/^home$|^ホーム/i, 'home']];
const folder = (s: string) => FOLDERS.find(([re]) => re.test(s.trim()))?.[1];
const ORDER: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, last: -1, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5 };
const FILE = '(?:files?|documents?|docs?|pdfs?|spreadsheets?|presentations?|slides|photos?|pictures?|essays?|reports?|notes? file|homework)';
const EXT = /\.(txt|md|pdf|docx?|xlsx?|pptx?|csv|png|jpe?g|gif|json|html?|py|js|ts|wav|mp[34])$/i;

/** "the file called budget", "my budget spreadsheet", "budget.xlsx" -> "budget" and a kind. */
function fileName(s: string): string {
  const named = /\b(?:called|named) (.+)$/i.exec(bare(s));
  if (named) return bare(named[1]); // the exact name was given, so keep every word of it
  return bare(s).replace(new RegExp(`^(?:the |my |a |an )?(?:${FILE} )?(?:called |named |about |with the name )`, 'i'), '').replace(/^(the|my|a|an) /i, '')
    .replace(new RegExp(` (?:${FILE})$`, 'i'), (m) => (/pdf|spreadsheet|presentation|slides|photo|picture/i.test(m) ? m : '')).trim();
}

function one(raw: string, before: Command | undefined): Command | null {
  const t = end(raw.normalize('NFKC')).replace(/^(?:can|could|would|will) you (?:please )?|^(?:please|now|i want you to|i'd like you to|let's|go ahead and)\s+/gi, '').replace(/\s+(?:please|for me|now)$/i, '').trim();
  let m: RegExpExecArray | null;

  // ----- moving around a page -----
  if (/^(?:go |take me )?back(?: (?:a|one|to the (?:last|previous)) page)?$|^(?:the )?previous page$/i.test(t)) return { do: 'go', to: 'back' };
  if (/^go forward$|^(?:the )?next page in history$/i.test(t)) return { do: 'go', to: 'forward' };
  if (/^(?:reload|refresh)(?: (?:the |this )?page)?$/i.test(t)) return { do: 'go', to: 'reload' };
  if ((m = /^(?:scroll|go|move)(?: (?:to|all the way))?(?: to)?(?: the)? ?(down|up|top|bottom)(?: (?:a bit|a little|more|again|the page|of (?:the |this )?page))*$/i.exec(t)) && /^scroll|top|bottom/i.test(t)) return { do: 'scroll', to: m[1].toLowerCase() as 'down' };
  if (/^(?:page down|keep scrolling|scroll)$/i.test(t)) return { do: 'scroll', to: 'down' };
  if (/^page up$/i.test(t)) return { do: 'scroll', to: 'up' };
  if (/^(?:show|give me|display)(?: me)?(?: the)? (?:numbers|links|buttons)(?: on (?:the|this) page)?$|^number the links$|^what can i click$/i.test(t)) return { do: 'numbers', on: true };
  if (/^(?:hide|remove|clear)(?: the)? numbers$/i.test(t)) return { do: 'numbers', on: false };
  if (/^(?:close|hide|exit|leave)(?: the| this)? (?:browser|page|tab|web ?site|workspace|document)$/i.test(t)) return { do: 'close' };
  if (/^open (?:this|it|the page|this page)(?: up)? in (?:my|the|a)(?: own| normal| real| default)? browser$/i.test(t)) return { do: 'own-browser' };
  if (/^(?:press|hit) (?:enter|return)$|^(?:submit|send)(?: (?:it|that|this|the form))$|^submit$/i.test(t)) return { do: 'enter' };
  if ((m = /^(?:click|tap|press|select|choose|hit)(?: on)?(?: the)? (?:number |link |button )?(\S.*)$/i.exec(t))) {
    const what = digits(bare(m[1])).replace(/ (?:button|link|tab|icon|menu|option|checkbox)$/i, '');
    const nth = ORDER[what.toLowerCase().replace(/ (?:one|link|result|button)$/, '')];
    if (/^\d{1,3}$/.test(what)) return { do: 'click', n: Number(what) };
    if (nth) return { do: 'click', n: nth };
    return { do: 'click', label: what };
  }
  if ((m = /^(?:type|enter|write|put|fill in)(?: in)? ["“]?(.+?)["”]? (?:in|into|in to|on)(?: the)? (.+?)(?: (?:field|box|bar))?(?: and (?:press enter|search|submit|hit enter|go))?$/i.exec(t)) && !/^(?:a|an|me|down)\b/i.test(m[1]) && !/^(?:japanese|english|chinese|french|korean|spanish|german|malay|my (?:list|notes?))$/i.test(m[2])) return { do: 'fill', text: bare(m[1]), field: bare(m[2]), enter: /and (?:press enter|search|submit|hit enter|go)$/i.test(t) };
  if ((m = /^type(?: in)? ["“]?(.+?)["”]?( and (?:press enter|search|submit|hit enter|go))?$/i.exec(t))) return { do: 'fill', text: bare(m[1]), enter: !!m[2] };
  if ((m = /^(?:find|look for|highlight|search for) (?:the (?:words?|text) )?(.+?) (?:on|in) (?:the|this) (?:page|article|site|document)$/i.exec(t))) return { do: 'find-text', q: bare(m[1]) };

  // ----- reading -----
  if (/^(?:read|read out|read aloud)(?: me)?(?: out(?: loud)?)? (?:the |this )?(?:page|article|site|web ?site|story|it)(?: (?:aloud|out loud|to me|out))*$/i.test(t)) return { do: 'page', how: 'aloud' };
  if (/^(?:summari[sz]e|sum up|give me (?:a |the )?summary of|what(?:'s| is)(?: in)?|what does|tell me about) (?:(?:this|the|that)(?: web)? ?(?:page|article|site|document|file|pdf|story)|this|it)(?: (?:about|say|says|up))*$/i.test(t) && !/^what(?:'s| is) (?:this|it)$|^tell me about (?:this|it)$|^what does (?:this|it)$/i.test(t)) return { do: 'page', how: 'summary' };
  if ((m = new RegExp(`^(read|read out|read aloud|summari[sz]e)(?: me)? (.+?)(?: (?:aloud|out loud|to me))*$`, 'i').exec(t)) && (EXT.test(bare(m[2])) || new RegExp(`\\b${FILE}\\b`, 'i').test(m[2])) && !/\b(story|poem|joke|my notes|list)\b/i.test(m[2])) return { do: 'use-file', q: fileName(m[2]), how: /^read/i.test(m[1]) ? 'aloud' : 'summary' };
  if ((m = /^(read|summari[sz]e|open) (?:the )?(?:number )?(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th|\d{1,2})(?: (?:one|file|result|document))?$/i.exec(/\bnumber\b/i.test(t) ? digits(t) : t))) {
    const n = ORDER[m[2].toLowerCase()] ?? Number(m[2]);
    return /^open/i.test(m[1]) ? { do: 'open-file', n } : { do: 'use-file', n, how: /^read/i.test(m[1]) ? 'aloud' : 'summary' };
  }

  // ----- the laptop -----
  if (/^(?:take|grab|capture)(?: me)?(?: a| the)? (?:screen ?shot|picture of (?:the|my) screen)$|^screen ?shot$/i.test(t)) return { do: 'screenshot' };
  if (/\bbattery\b/i.test(t) && /^(?:how|what|check|is|show|battery)/i.test(t) && !/\bwork|invent|made|explain/i.test(t)) return { do: 'status', what: 'battery' };
  if (/^(?:how much|what|check|show).*\b(?:free |disk |storage )?(?:space|storage)\b.*(?:left|free|have|laptop|computer|disk|drive|$)/i.test(t) && /\b(left|free|disk|storage|laptop|computer|drive)\b/i.test(t) && !/\bouter\b/i.test(t)) return { do: 'status', what: 'storage' };
  if (/^(?:how much|check|show).*\b(?:memory|ram)\b.*(?:left|free|have|using|laptop|computer)/i.test(t)) return { do: 'status', what: 'memory' };
  if (/^copy (?:that|it|this|your answer|the answer|the last answer)$/i.test(t)) return { do: 'copy' };
  if ((m = /^save (?:this|the|our|that) (conversation|chat|talk|page|article|answer|reply)(?: (?:as|to)(?: a)?(?: file)?(?: (?:called|named))? ?(.*))?$/i.exec(t)) || (m = /^save (that|it|this)(?: (?:as|to)(?: a)?(?: file)?(?: (?:called|named))? ?(.*))?$/i.exec(t))) {
    const what = /conv|chat|talk/i.test(m[1]) ? 'chat' : /page|article/i.test(m[1]) ? 'page' : 'reply';
    return { do: 'save', what, ...(bare(m[2] ?? '') && !/^(?:a )?(?:file|my (?:computer|laptop|documents))$/i.test(bare(m[2] ?? '')) ? { name: bare(m[2]!) } : {}) };
  }
  if ((m = /^(?:create|make|write|save|start)(?: me)?(?: a)?(?: new)? (?:text )?(?:file|document)(?: (?:called|named) (.+?))?(?: (?:that says|saying|with(?: the text)?|containing) (.+))$/i.exec(t))) return { do: 'save', what: 'reply', text: bare(m[2]), ...(m[1] ? { name: bare(m[1]) } : {}) };
  if ((m = /^(?:find|look for|search for|where(?:'s| is| are)|locate) (.+)$/i.exec(t)) && (EXT.test(bare(m[1])) || new RegExp(`^(?:the |my |a |any )?${FILE} (?:called|named|about)|^(?:my|the) .*\\b${FILE}$|\\b${FILE} (?:on|in) (?:my|the|this) (?:laptop|computer|pc|downloads|documents|desktop)`, 'i').test(m[1]))) return { do: 'find-file', q: fileName(m[1].replace(/ (?:on|in) (?:my|the|this) (?:laptop|computer|pc|downloads|documents|desktop)(?: folder)?$/i, '')) };
  if ((m = /^(?:open|show)(?: me)?(?: up)? (?:my |the )?(.+?)(?: folder| directory)$/i.exec(t)) && folder(m[1])) return { do: 'folder', name: folder(m[1])! };
  if ((m = /^open (?:my |the )?(downloads|documents|desktop|pictures|videos)$/i.exec(t))) return { do: 'folder', name: folder(m[1])! };

  // ----- the web -----
  if ((m = /^(?:search|look)(?: up| for)?(?: the)? ?(.+?)? (?:on|in|with|using) ([\w .]+?)(?: for (.+))?$/i.exec(t)) && site(m[2])) { const q = bare(m[3] ?? m[1] ?? '').replace(/^(?:for|up) /i, ''); if (q) return { do: 'search', q, on: site(m[2]) }; }
  if ((m = /^search ([\w .]+?) for (.+)$/i.exec(t)) && (site(m[1]) || /^(?:the )?(?:web|internet|online)$/i.test(m[1]))) return { do: 'search', q: bare(m[2]), on: site(m[1]) };
  if ((m = /^(?:google|search(?: the (?:web|internet))?(?: for)?|look up|web search(?: for)?) (.+?)(?: (?:online|on the (?:web|internet)))?$/i.exec(t)) && !/^(?:my|the) .*(?:list|notes)$/i.test(m[1]) && (!/^look up/i.test(t) || /online|web|internet/i.test(t))) return { do: 'search', q: bare(m[1]), on: before?.do === 'open' ? before.site : null };
  if ((m = /^(?:play|watch|listen to|put on) (.+?) on (youtube music|youtube|spotify|netflix|twitch|niconico)$/i.exec(t))) return { do: 'search', q: bare(m[1]), on: site(m[2]) };
  if ((m = /^(?:go to|visit|take me to|browse to|navigate to) (.+)$/i.exec(t)) && site(m[1])) return { do: 'open', name: bare(m[1]), site: site(m[1]) };
  if ((m = /^(?:open(?: up)?|launch|start|run|bring up) (.+)$/i.exec(t))) {
    const what = bare(m[1]).replace(/^(?:the|my|an?) (?!.*\.)/i, '').replace(/ (?:app|application|program|web ?site|website)$/i, '');
    if (EXT.test(what) || new RegExp(`^${FILE} (?:called|named)|\\b(?:pdf|spreadsheet|presentation|document|file)$`, 'i').test(what)) return { do: 'open-file', q: fileName(what) };
    // "open up about your feelings", "start a story", "run through my plan" are talk, not commands.
    if (/^(?:a|an|about|with|talking|telling|over|again|counting|the (?:door|window))\b/i.test(m[1]) || /^(?:start|run|bring up|open up)/i.test(t) && !site(what) && what.split(' ').length > 2 || what.split(' ').length > 4) return null;
    return { do: 'open', name: what, site: site(what) };
  }
  return null;
}

function oneJa(raw: string, before: Command | undefined): Command | null {
  const t = end(raw.normalize('NFKC')).replace(/^(?:ねえ|じゃあ|では|次に|それから|そして)[、\s]*/, '');
  const please = '(?:て(?:ください|もらえる|くれる|ほしい|ね|よ)?|てみて|たい|る|く)?';
  let m: RegExpExecArray | null;
  if (/^(?:前のページに|一つ前に|ひとつ前に)?戻(?:って|る|ってください)$|^前のページ$/.test(t)) return { do: 'go', to: 'back' };
  if (/^(?:次に)?進(?:んで|む)(?:ください)?$/.test(t)) return { do: 'go', to: 'forward' };
  if (/^(?:ページを)?(?:更新|再読み込み|リロード)(?:して|する)?(?:ください)?$/.test(t)) return { do: 'go', to: 'reload' };
  if (/(?:一番|いちばん)上(?:に|へ|まで)/.test(t) && /(スクロール|行って|戻って|移動)/.test(t)) return { do: 'scroll', to: 'top' };
  if (/(?:一番|いちばん)下(?:に|へ|まで)/.test(t) && /(スクロール|行って|移動)/.test(t)) return { do: 'scroll', to: 'bottom' };
  if (/^上(?:に|へ)?スクロール/.test(t)) return { do: 'scroll', to: 'up' };
  if (/^(?:もっと)?下?(?:に|へ)?スクロール/.test(t)) return { do: 'scroll', to: 'down' };
  if (/(?:番号|リンク|ボタン)(?:を|の一覧を)?(?:見せて|表示|出して)/.test(t)) return { do: 'numbers', on: true };
  if (/番号を?(?:消|隠)/.test(t)) return { do: 'numbers', on: false };
  if (/^(?:ブラウザ|ページ|画面|ウェブサイト|文書)を?(?:閉じ|消し)/.test(t)) return { do: 'close' };
  if (/(?:いつもの|普段の|自分の)ブラウザ(?:で)?開/.test(t)) return { do: 'own-browser' };
  if (/^(?:エンター|Enter|送信)(?:キー)?(?:を)?(?:押して|して)?/i.test(t)) return { do: 'enter' };
  if ((m = /^[「『]?(.+?)[」』]?(?:番)?(?:のボタン|のリンク)?(?:を)?(?:クリック|タップ|押し|選ん)/.exec(t))) { const w = kanjiDigits(m[1]).replace(/番(目)?(の.*)?$/, ''); return /^\d{1,3}$/.test(w) ? { do: 'click', n: Number(w) } : { do: 'click', label: w }; }
  if ((m = /^(.+?)(?:の欄|欄|ボックス|バー)?に[「『]?(.+?)[」』]?と(?:入力|打っ|書い)(.*)$/.exec(t))) return { do: 'fill', field: m[1], text: m[2], enter: /検索|送信|エンター/.test(m[3]) };
  if ((m = /^[「『]?(.+?)[」』]?と(?:入力|打っ)(.*)$/.exec(t))) return { do: 'fill', text: m[1], enter: /検索|送信|エンター/.test(m[2]) };
  if ((m = /^(?:この)?ページ(?:の中)?(?:で|から)[「『]?(.+?)[」』]?を(?:探し|見つけ|検索)/.exec(t))) return { do: 'find-text', q: m[1] };
  if (/(?:この|今の)?(?:ページ|記事|サイト|文書|ファイル|PDF)(?:の内容)?を?(?:要約|まとめ)/i.test(t) && !/[「『]/.test(t) && !/という/.test(t)) return { do: 'page', how: 'summary' };
  if (/^(?:この|今の)?(?:ページ|記事|サイト)を?(?:読み上げ|読んで)/.test(t)) return { do: 'page', how: 'aloud' };
  if ((m = /^[「『]?(.+?)[」』]?(?:という)?(?:ファイル|書類|文書)を(読|要約|まとめ|開|探|見つけ)/.exec(t))) return /読/.test(m[2]) ? { do: 'use-file', q: m[1], how: 'aloud' } : /要約|まとめ/.test(m[2]) ? { do: 'use-file', q: m[1], how: 'summary' } : /開/.test(m[2]) ? { do: 'open-file', q: m[1] } : { do: 'find-file', q: m[1] };
  if ((m = /^(.+?)番?目(?:のファイル|の)?を(読|要約|開)/.exec(kanjiDigits(t))) && /^\d+$/.test(m[1].replace(/番$/, ''))) { const n = Number(m[1].replace(/番$/, '')); return /開/.test(m[2]) ? { do: 'open-file', n } : { do: 'use-file', n, how: /読/.test(m[2]) ? 'aloud' : 'summary' }; }
  if (/スクリーンショット|スクショ/.test(t) && /(撮|取|とって|して)/.test(t)) return { do: 'screenshot' };
  if (/(バッテリー|電池)/.test(t) && /(どのくらい|どれくらい|残り|何パーセント|教えて|確認|ある)/.test(t)) return { do: 'status', what: 'battery' };
  if (/(空き容量|ストレージ|ディスク)/.test(t) && /(どのくらい|どれくらい|残り|教えて|確認|いくつ|は)/.test(t)) return { do: 'status', what: 'storage' };
  if (/^(?:それ|これ|今の|今の答え|答え)を?コピー/.test(t)) return { do: 'copy' };
  if ((m = /^(?:この)?(会話|ページ|答え|それ|これ)を?(?:[「『](.+?)[」』]という名前で)?保存/.exec(t))) return { do: 'save', what: m[1] === '会話' ? 'chat' : m[1] === 'ページ' ? 'page' : 'reply', ...(m[2] ? { name: m[2] } : {}) };
  if ((m = /^(.+?)(?:の)?フォルダ[ーを]*(?:を)?(?:開|見せ)/.exec(t)) && folder(m[1])) return { do: 'folder', name: folder(m[1])! };
  if ((m = /^(.+?)で[「『]?(.+?)[」』]?(?:を|について)?(?:検索|調べ|探し|さがし|再生|流し)/.exec(t)) && (site(m[1]) || /^(?:ネット|ウェブ|インターネット)$/.test(m[1]))) return { do: 'search', q: m[2], on: site(m[1]) };
  if ((m = /^[「『]?(.+?)[」』]?(?:を|について)(?:ネットで|ウェブで|インターネットで)?検索/.exec(t))) return { do: 'search', q: m[1], on: before?.do === 'open' ? before.site : null };
  if ((m = new RegExp(`^(.+?)(?:の?アプリ|のサイト|のページ)?を?(?:開い|開け|開く|ひらい|起動し|起動|立ち上げ|表示し)${please}`).exec(t)) && m[1].length < 24 && !/何|いつ|どこ|誰|なぜ|どう/.test(m[1])) return folder(m[1]) && !site(m[1]) ? { do: 'folder', name: folder(m[1])! } : { do: 'open', name: bare(m[1]), site: site(m[1]) };
  return null;
}

/** One command, or several joined by "and then". Null unless every part is understood. */
export function understand(text: string, lang: string): Command[] | null {
  const ja = lang === 'ja' || /[\u3040-\u30ff]/.test(text);
  const parts = ja
    ? text.split(/(?<=(?:開い|起動し|検索し|押し|戻っ|スクロールし)て)[、,\s]*(?:から|それから|そして)?[、,\s]*(?=\S)/)
    : text.split(/\s*(?:[,.;]\s*)?(?:\band then\b|\bthen\b|\band\b|\bafter that\b)\s+(?=(?:open|go|search|look up|find|click|tap|press|type|scroll|read|summari[sz]e|save|show|play|take|copy|close)\b)/i);
  const out: Command[] = [];
  for (const p of parts) {
    if (!end(p)) continue;
    const c = ja ? oneJa(p, out.at(-1)) : one(p, out.at(-1));
    if (!c) {
      // "type cats and press enter" splits into a command and its ending.
      if (out.length === 0) return ja ? null : whole(text);
      return null;
    }
    out.push(c);
  }
  return out.length ? out : null;
}
const whole = (text: string) => { const c = one(text, undefined); return c ? [c] : null; };

/** Is this an answer to "shall I?" */
export function yesNo(text: string): 'yes' | 'no' | null {
  const t = end(text.normalize('NFKC').toLowerCase());
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|please do|yes please|of course|allow(?: it)?|confirm|はい|うん|ええ|いいよ|お願い(?:します)?|やって|許可(?:する|します)?|オーケー|オッケー)(?:[,、 ].{0,18})?$/.test(t)) return 'yes';
  if (/^(?:no|nope|nah|don'?t|do not|cancel|stop|never ?mind|not now|no thanks?|いいえ|いや|だめ|ダメ|やめて|キャンセル|しないで|結構です)(?:[,、 ].{0,18})?$/.test(t)) return 'no';
  return null;
}
