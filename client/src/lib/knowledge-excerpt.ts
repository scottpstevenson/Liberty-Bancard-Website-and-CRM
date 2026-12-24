/** Plain excerpt only: never render source HTML or fetch linked media. Full source stays unchanged. */
export function knowledgeExcerpt(source:string,limit=160){
 const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
 const text=source.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  .replace(/<\/?[a-z][^>]*>/gi,' ').replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
  .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+)/gm,'').replace(/(`{1,3}|\*\*|__)/g,'')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(match,key:string)=>{
   if(!key.startsWith('#'))return entities[key.toLowerCase()]??match;
   const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
  }).replace(/\s+/g,' ').trim();
 if(text.length<=limit)return text;const clipped=text.slice(0,limit);const boundary=clipped.lastIndexOf(' ');return clipped.slice(0,boundary>limit*.6?boundary:limit).trimEnd()+'…';
}
