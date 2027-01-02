/**
 * "Tada" is not a word that speech recognition expects, so it is written down
 * differently almost every time: "Toa", "Totter", "Ttter", "Todd", "Ta to", "T us".
 * Listing spellings never ends, so this goes by the shape of the sound instead: a T,
 * a short vowel, perhaps another T or D, and a vowel. Ordinary words of that shape
 * ("to", "tea", "Todd", "data") only count when something else shows that it was a call.
 */
const HELLO = /^(?:hey|hay|hy|heya|hi|ok|okay|hello|yo)\b[\s,.!?]*/i;
/** One word with the sound of "tada". */
const SHAPE = /^(?:t+[aeiou]*(?:[td]*)(?:[aeiou]+[hr]?)?|tatada|toama|tama|d[ao]+d+ah?|data)$/i;
/** The beginnings of sounds, which are not words anyone starts a sentence with. */
const PIECE = /^(?:t|ta|taa|tad|tat|tet|tah)$/i;
/** Real words. A pause after them, or a greeting before them, makes them a call. */
const WORD = /^(?:tea|tee|toe|tie|tied|tide|tot|tote|todd|ted|toad|tutu|toto|tattoo|tutor|tour|tear|tier|tar|tater|tiara|dad|dada)$/i;
/** Too common even for that: these need a pause, and no greeting helps. */
const COMMON = /^(?:to|too|data)$/i;
/** The name split in two: "ta to", "T us", "Ted us". */
const SPLIT = /^(?:t|ta|tad|to|tie|tea|ted)[\s-]+(?:to|us|a|ta|da+h?)\b(?!['’])/i;
/** How a request begins. */
const ASK = /^(?:what|when|where|who|why|how|which|open|close|stop|start|set|tell|show|find|search|play|read|add|remind|remember|click|press|scroll|go|help|please|turn|save|summari[sz]e|type|take|make|give|write|translate|define|convert|pause|cancel|thanks?)\b/i;

const HELLO_JA = /^(?:ねえ|ねぇ|ね(?=[、\s]|ただ)|ヘイ|はい|オーケー|オッケー)[、\s]*/;
const NAME_JA = /^(?:ただ|だだ(?=[、,])|タダ|多田|唯|只|tada)/i;
/** Words that only begin like the name: ただし, ただち, ただの, ただ一つ, ただただ. */
const LONGER_JA = /^(?:し|ち|の|で|は|が|だ|た|よ|け|な|単|一|ひと|者|飯|乗|働|事|同然)/;
/** How a request or a question sounds in Japanese. */
const ASK_JA = /(?:[てで]|ください|下さい|[かな]|お願い(?:します)?|おねがい(?:します)?)[。？?！!\s]*$|何|誰|どこ|いつ|なぜ|どう|いくら|いくつ|教え/;

const after = (s: string, n: number) => s.slice(n).replace(/^[\s,.!?…、。！？]+/, '');

function english(t: string): string | null {
  const s = t.replace(HELLO, '');
  const greeted = s.length < t.length;
  const split = SPLIT.exec(s);
  if (split) {
    const rest = after(s, split[0].length);
    if (/[\s-]da+h?$/i.test(split[0]) || !rest || /^\s*[,.!?]/.test(s.slice(split[0].length)) || ASK.test(rest)) return rest;
  }
  const word = /^[a-z]+(?!['’a-z])/i.exec(s)?.[0];
  if (!word || !SHAPE.test(word)) return null;
  const rest = after(s, word.length);
  const pause = /^\s*(?:[,.!?…]|$)/.test(s.slice(word.length));
  if (COMMON.test(word)) return pause && !greeted ? rest : null;
  if (WORD.test(word)) return pause || greeted ? rest : null;
  if (PIECE.test(word)) return pause || greeted || ASK.test(rest) ? rest : null;
  return rest;
}

function japanese(t: string): string | null {
  const s = t.replace(HELLO_JA, '');
  const name = NAME_JA.exec(s)?.[0];
  if (!name) return null;
  const tail = s.slice(name.length);
  if (/^(?:[、,。.！!？?\s]|$)/.test(tail)) return after(tail, 0);
  // Without a pause: "ただいま" alone means "I'm home", but "ただいま何時" is a call and then "what time is it now".
  const now = /^(?:いま|今|は(?=何時))(?=何|どこ|誰|いくつ)/.exec(tail);
  if (now) return `今${tail.slice(now[0].length)}`;
  return !/^(?:いま|今(?![日週月年晩夜朝]))/.test(tail) && !LONGER_JA.test(tail) && ASK_JA.test(tail) ? tail : null;
}

/** What was said after the name, or null when the name was not called. */
export function afterName(text: string): string | null {
  const t = text.trim().replace(/^[^\p{L}\p{N}]+/u, '');
  return english(t) ?? japanese(t);
}
