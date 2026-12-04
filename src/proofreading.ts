export type Suggestion = { start: number; end: number; before: string; after: string; reason: string };

const rules = [
  { pattern: /(?:^|[\s、・／/（(])(?:海鲜|味噌|酱油|豚骨|盐味|鸡汤)?(啦面)(?=$|[\s\d０-９、，,。元円/）)])/gu,
    replacement: '拉面', reason: '菜单里常用的料理名是「拉面」。' },
  { pattern: /(?:^|[\s、・／/（(])(?:にぎり)?(ラ一メン)(?=$|[\s\d０-９、，,。元円/）)])/gu,
    replacement: 'ラーメン', reason: '日文料理名使用长音符号「ー」。' },
];

export function suggestProofreading(text: string): Suggestion[] {
  return text.split('\n').reduce<{ start: number; suggestions: Suggestion[] }>((result, line) => {
    for (const { pattern, replacement, reason } of rules) {
      for (const match of line.matchAll(pattern)) {
        const before = match[1];
        const start = result.start + match.index + match[0].lastIndexOf(before);
        result.suggestions.push({ start, end: start + before.length, before, after: replacement, reason });
      }
    }
    result.start += line.length + 1;
    return result;
  }, { start: 0, suggestions: [] }).suggestions;
}

export function applySuggestion(text: string, suggestion: Suggestion) {
  const { start, end, before, after } = suggestion;
  if (text.slice(start, end) !== before) return text;
  return text.slice(0, start) + after + text.slice(end);
}

export function repairMenuOcr(text: string) {
  return text
    .replace(/^[枪抢]就鱼$/u, '枪鱿鱼')
    .replace(/^鼯[鱼魚](?=$|\s|[（(])/u, '鯃鱼')
    .replace(/黄尾师鱼(?=$|[双刺握寿\s])/gu, '黄尾鰤鱼')
    .replace(/(芝麻[渍漬]肥嫩)真修/gu, '$1真鲹');
}

export function repairBilingualOcr(text:string) {
  return text
    .replace(/(甜[虾蝦].{0,5}甘)工(?=ビ|ヒ|$)/gu,'$1エ')
    .replace(/(甜[虾蝦].{0,5}甘エ)ヒ(?=手|$)/gu,'$1ビ')
    .replace(/([中大][腩腹]\s*[中大])[ト卜][口ロ](?=$|\s)/gu,'$1トロ')
    .replace(/((?:マグロ|マ口|エビ)手)[卷](?=き)/gu,'$1巻')
    .replace(/(油甘[魚鱼]\s*カン)バチ(?=$|\s)/gu,'$1パチ')
    .replace(/(生[蠔蚝]\s*牡)[媚螨嫣](?=$|\s)/gu,'$1蠣')
    .replace(/((?:蘇|苏)打水\s*ソー)グ水(?=$|\s)/gu,'$1ダ水')
    .replace(/可ロ可(?=[樂乐])/gu,'可口可');
}
