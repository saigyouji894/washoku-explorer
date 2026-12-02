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
