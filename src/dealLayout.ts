import { menuGroup, sourceNoise, type SourceLine } from './menuDocument';
import { findPrice, parseAmount, type MenuPrice } from './money';
import { joinRows, type TextBlock } from './posterLayout';
import {
  isCountField, isDiscountLabel, isIncludedLabel, isPurchase, isScanNoise, normalizeScanText, structuredLine, visualRow,
} from './scanText';

const packageLabel = /^(?:omakase|おまかせ|主厨套餐|主廚套餐|厨师发办)|(?:套餐|コース|御献立)$/iu;
const y = (block: TextBlock) => block.region.y + block.region.height / 2;
const x = (block: TextBlock) => block.region.x + block.region.width / 2;

function wholeQuote(text: string) {
  const price = findPrice(text);
  return price && price.start===0 && price.end===text.length ? price : null;
}

function checkoutPrice(blocks: TextBlock[], checkout: TextBlock) {
  const offers = new Map<string, MenuPrice>();
  for (const block of blocks) {
    if (!isDiscountLabel(block.text) || Math.abs(y(checkout)-y(block))>.09 || Math.abs(x(checkout)-x(block))>.27) continue;
    const label = normalizeScanText(block.text);
    const offer = findPrice(label);
    const printed = offer && offer.end===label.length ? [offer] : blocks.flatMap(candidate=>{
      const withinRow = Math.abs(y(candidate)-y(block))<.020 &&
        candidate.region.x>=block.region.x+block.region.width-.014 &&
        candidate.region.x-block.region.x-block.region.width < .14;
      const verticalNeighbor = Math.abs(x(candidate)-x(block))<.05 && y(candidate)>y(block) && y(candidate)-y(block)<.034;
      const price = (withinRow || verticalNeighbor) && wholeQuote(normalizeScanText(candidate.text));
      return price ? [price] : [];
    });
    for (const {price} of printed) if (price.amount>0) {
      offers.set([price.amount,price.currency,price.symbol].join(':'),price);
    }
  }
  return offers.size===1 ? [...offers.values()][0] : undefined;
}

export function dealMenuLines(blocks: TextBlock[]): SourceLine[] | null {
  const checkout = blocks.find(block=>y(block)>.60 && isPurchase(block.text));
  const main = blocks.filter(block=>{
    if ((checkout && y(block)>=y(checkout)-.018) || isScanNoise(block.text)) return false;
    const text = normalizeScanText(block.text);
    if (parseAmount(text)!==null) return false;
    if (block.region.x<.70 || isIncludedLabel(text) || isCountField(text)) return true;
    const amount = findPrice(text);
    return amount && amount.end===text.length && (amount.start===0 || isCountField(text.slice(0,amount.start)));
  });
  const rows = joinRows(main).map(line=>visualRow(line,true));
  const headings = rows.filter(row=>packageLabel.test(row.label) && !sourceNoise.test(row.label) &&
    (row.price?.price.amount ?? 1)>0 && !row.alreadyIncluded);
  if (headings.length!==1) return null;
  const [heading] = headings;
  const index = rows.indexOf(heading);
  const body = rows.slice(index+1);
  const members = body.filter(row=>row.portion && (row.alreadyIncluded || row.price?.price.amount===0) && /\p{L}/u.test(row.label));
  if (members.length<3 || !checkout && members.filter(row=>row.alreadyIncluded).length<3) return null;

  const result: SourceLine[] = [];
  const above = rows[index-1];
  if (above?.line.region && heading.line.region && above.line.region.x<.24 &&
      heading.line.region.y-above.line.region.y<.065 &&
      /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2,12}$/u.test(above.label) &&
      !above.price && !menuGroup(above.label) && !sourceNoise.test(above.label) &&
      rows.slice(0,index-1).some(row=>/(?:单人餐|双人餐|多人餐)/u.test(row.label))) {
    result.push({...above.line,text:'店名：'+above.label});
  }
  result.push({...structuredLine(heading),setHeading:true,offerPrice:checkout ? checkoutPrice(blocks,checkout) : undefined});
  for (const row of body) {
    const group = menuGroup(row.label,true);
    if (group && !row.portion && !row.priceText) result.push({...row.line,text:group});
    else if ((row.portion || row.price || row.alreadyIncluded) && /\p{L}/u.test(row.label) &&
      !isScanNoise(row.label) && !sourceNoise.test(row.label)) result.push(structuredLine(row));
  }
  return result;
}
