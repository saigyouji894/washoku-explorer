import { menuGroup, type SourceLine } from './menuDocument';
import { findPrice, normalizeUnit, type MenuPrice } from './money';
import { repairMenuOcr } from './proofreading';
import { joinRows, type TextBlock } from './posterLayout';

const checkoutLabel = /立即\s*团购/u;
const packageLabel = /^(?:omakase|おまかせ|主厨套餐|主廚套餐|厨师发办)/iu;
const portionSuffix = /\(\s*(\d{1,3})\s*(人前|份|片|贯|貫|只|隻|位|人|个|個|杯|盘|盤|碟|枚)\s*\)$/u;
const normalized = (text: string) => text.normalize('NFKC').trim();
const y = (block: TextBlock) => block.region.y + block.region.height / 2;
const x = (block: TextBlock) => block.region.x + block.region.width / 2;

function cleanLabel(text: string) {
  return text.replace(/^[・·･•●◦\s]+/u, '')
    .replace(/\s*[>〉›»]?\s*推荐菜\s*TOP\s*[.·]?\s*\d+\s*$/iu, '')
    .replace(/\s*[>〉›»]+\s*$/u, '').trim();
}

function readRow(line: SourceLine) {
  const text = normalized(line.text);
  const amount = findPrice(text);
  const lastPrice = amount && amount.end === text.length ? amount : null;
  const content = (lastPrice ? text.slice(0, lastPrice.start) : text).trimEnd();
  const portion = portionSuffix.exec(content);
  const label = repairMenuOcr(cleanLabel(portion ? content.slice(0, portion.index) : content));
  return {line, label, lastPrice, portion: portion ? portion[1] + normalizeUnit(portion[2]) : undefined,
    priceText: lastPrice ? text.slice(lastPrice.start) : ''};
}

export function dealMenuLines(blocks: TextBlock[]): SourceLine[] | null {
  const checkout = blocks.find(block => y(block) > .60 && checkoutLabel.test(block.text));
  if (!checkout) return null;
  const offers = new Map<number, MenuPrice>();
  for (const block of blocks) {
    const label = /折后\s*(.+)$/u.exec(normalized(block.text));
    if (!label || Math.abs(y(checkout) - y(block)) > .05 || Math.abs(x(checkout) - x(block)) > .15) continue;
    const quoted = label[1].trim();
    const offer = findPrice(quoted);
    if (offer && offer.start === 0 && offer.end === quoted.length && offer.price.amount > 0) offers.set(offer.price.amount, offer.price);
  }
  if (offers.size !== 1) return null;
  const offerPrice = [...offers.values()][0];

  // Read the application's printed price and portion columns only. The cart badge is a bare number.
  const main = blocks.filter(block => {
    if (y(block) >= y(checkout) - .018) return false;
    if (block.region.x < .70) return true;
    const text = normalized(block.text);
    const amount = findPrice(text);
    const prefix = amount && amount.end === text.length ? text.slice(0, amount.start).trimEnd() : text;
    return (amount && amount.start === 0 && amount.end === text.length) || portionSuffix.test(prefix);
  });
  const rows = joinRows(main).map(readRow);
  const headings = rows.filter(row => packageLabel.test(row.label) && row.lastPrice && row.lastPrice.price.amount > 0);
  if (headings.length !== 1) return null;
  const [heading] = headings;
  const index = rows.indexOf(heading);
  const body = rows.slice(index + 1);
  if (body.filter(row => row.portion && row.lastPrice?.price.amount === 0).length < 3) return null;

  const result: SourceLine[] = [];
  const above = rows[index - 1];
  if (above?.line.region && heading.line.region && above.line.region.x < .24 &&
      heading.line.region.y - above.line.region.y < .065 &&
      /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2,12}$/u.test(above.label) &&
      !above.lastPrice && !menuGroup(above.label) &&
      rows.slice(0, index - 1).some(row => /(?:单人餐|双人餐|多人餐)/u.test(row.label))) {
    result.push({...above.line, text: '店名：' + above.label});
  }
  result.push({...heading.line, text: heading.label + ' ' + heading.priceText, offerPrice});
  for (const {line, label, portion, priceText} of body) {
    const group = menuGroup(label, true);
    if (group && !portion && !priceText) result.push({...line, text: group});
    else if (portion && /\p{L}/u.test(label)) result.push({...line, text: (label + ' ' + priceText).trimEnd(), portion});
  }
  return result;
}
