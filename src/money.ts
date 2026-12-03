export type MenuPrice = { amount: number; currency: '元' | '円' | null; unit: string; count: number | null; symbol?: '¥' };

const digits: Record<string, number> = { 一:1, 二:2, 两:2, 兩:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9, 十:10 };
const value = '(?:\\d{1,3}(?:,\\d{3})+|\\d{1,7})(?:\\.\\d{1,2})?';
const explicit = new RegExp('(?<![\\d.])(?:[¥￥]\\s*)?(' + value + ')\\s*(人民币|日元|CNY|RMB|JPY|元|円)(?![A-Z])|[¥￥]\\s*(' + value + ')', 'iu');
const bare = new RegExp('(?<=\\s)(' + value + ')\\s*$', 'u');
const valueOnly = new RegExp('^' + value + '$', 'u');
const unitPattern = /^\s*(?:\/|每)?\s*([一二两兩三四五六七八九十\d]{1,3})?\s*(人前|貫|贯|份|位|人|套|枚|件|碗|盘|盤|杯|只|隻|条|條|片|串|個|个|皿|本|点|碟|g|克)(?=$|[\s,，、；;：:。()（）])/u;
const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

export const normalizeUnit = (unit:string) => unit.replaceAll('貫','贯').replaceAll('隻','只').replaceAll('盤','盘').replaceAll('條','条').replaceAll('個','个');

export function findPrice(input: string, allowBare = false) {
  const text = input.normalize('NFKC');
  const match = explicit.exec(text) ?? (allowBare ? bare.exec(text) : null);
  if (!match) return null;
  const amount = Number((match[1] ?? match[3]).replaceAll(',', ''));
  const currencyText = match[2];
  const currency = currencyText ? /円|日元|JPY/i.test(currencyText) ? '円' : '元' : null;
  const tail = match.index + match[0].length;
  const unitMatch = unitPattern.exec(text.slice(tail));
  const unit = normalizeUnit(unitMatch?.[2] ?? '');
  const count = unit ? unitMatch?.[1] ? (digits[unitMatch[1]] ?? Number(unitMatch[1])) || null : 1 : null;
  const price: MenuPrice = { amount, currency, unit, count };
  if(!currency && match[0].startsWith('¥'))price.symbol='¥';
  return { price, start: match.index, end: tail + (unitMatch?.[0].length ?? 0) };
}

export function parseAmount(text: string) {
  return valueOnly.test(text.trim()) ? Number(text.trim().replaceAll(',', '')) : null;
}

export function formatPrice(price: MenuPrice) {
  const unit = price.unit ? '／' + (price.count && price.count > 1 ? price.count : '') + price.unit : '';
  const marker=price.symbol && !price.currency ? price.symbol : '';
  return marker+formatAmount(price.amount, price.currency)+unit;
}

export const formatAmount = (amount: number, currency: MenuPrice['currency']) =>
  numberFormat.format(amount) + (currency ? ' ' + currency : '');
