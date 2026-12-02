import { findConcepts, type Concept } from './catalog';

const amountPattern = /(?<![\d.])(\d{1,7}(?:\.\d{1,2})?)\s*(人民币|CNY|元|円|JPY)(?![A-Z])/i;
const unknownCurrencyPattern = /(?:[¥￥]\s*(\d{1,7}(?:\.\d{1,2})?)|(\d{1,7}(?:\.\d{1,2})?)\s*(?=(?:\/|每)?\s*(?:[一二两三四五六七八九十\d]+\s*)?(?:贯|貫|份|枚|件)|\s*$))/u;
const unitsPattern = /^\s*(?:(\/|每)\s*)?([一二两三四五六七八九十]|[1-9]\d{0,2})?\s*(贯|貫|份|枚|件)\s*/u;
const counts: Record<string, number> = { 一:1, 二:2, 两:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9, 十:10 };

export type Price = { amount: number; currency: '元' | '円' | null; unit: string | null; count: number | null; set: boolean; canOrderOne: boolean | null };
export type MenuRow = { raw: string; entryIds: string[]; price: Price | null; concepts?: Concept[]; reviewDate?: boolean };
type SavedText = { id: string; time: number; before: string; text: string };
export type MenuAnalysis = SavedText & { kind?: 'analysis'; rows: MenuRow[]; budget: number | null };
export type MenuDraft = SavedText & { kind: 'draft' };
export type MenuRecord = MenuAnalysis | MenuDraft;

function readPrice(line: string): Price | null {
  const source = line.normalize('NFKC');
  const match = source.match(amountPattern);
  const uncertain = match ? null : source.match(unknownCurrencyPattern);
  const number = match?.[1] ?? uncertain?.[1] ?? uncertain?.[2];
  if (!number) return null;
  const suffixMatch = match ?? uncertain;
  const afterPrice = source.slice((suffixMatch?.index ?? 0) + (suffixMatch?.[0].length ?? 0));
  const units = afterPrice.match(unitsPattern);
  const unitToken = units?.[3];
  const countToken = units?.[2];
  const count = countToken ? (counts[countToken] ?? Number(countToken)) : units?.[1] ? 1 : null;
  const currency = match ? (/円|JPY/i.test(match[2]) ? '円' : '元') : null;
  const canOrderOne = /不可单点|仅套餐|不能单点/.test(source) ? false : /可单点/.test(source) ? true : null;
  return {
    amount:Number(number), currency, count,
    unit:unitToken === '貫' ? '贯' : unitToken ?? null,
    set:/套餐|おまかせ|お任せ|コース/.test(source),
    canOrderOne,
  };
}

export function parseMenu(text: string): MenuRow[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(raw => {
    const concepts = findConcepts(raw);
    const line = raw.normalize('NFKC');
    const datePattern = /\d{1,4}[年/-]\d{1,2}(?:[月/-]\d{1,2})?日?|\d{1,2}月\d{1,2}日|\d{1,2}:\d{2}/gu;
    const reviewDate = [...line.matchAll(datePattern)].length > 0;
    const pricedText = reviewDate ? line.replace(datePattern, ' ') : line;
    return {
      raw, concepts, entryIds: [...new Set(concepts.flatMap(concept => concept.candidateIds))],
      price: readPrice(pricedText), reviewDate,
    };
  });
}
