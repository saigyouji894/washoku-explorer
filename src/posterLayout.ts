import { findConcepts } from './catalog';
import { repairMenuOcr } from './proofreading';
import { findPeriods, mergeRegions, readDishLine, sourceNoise, stripPeriods, type Region, type SourceLine } from './menuDocument';
import { findPrice, parseAmount } from './money';

export type TextBlock = {text: string; region: Region; confidence?: number; corners?: [number, number][]};

const xCenter = (box: Region) => box.x + box.width / 2;
const yCenter = (box: Region) => box.y + box.height / 2;
const vertical = (box: Region) => box.height > box.width * 1.7;
const overlap = (a: number, sizeA: number, b: number, sizeB: number) => Math.max(0, Math.min(a+sizeA,b+sizeB)-Math.max(a,b));

export function joinRows(blocks: TextBlock[]): SourceLine[] {
  const rows: { center: number; height: number; blocks: TextBlock[] }[] = [];
  for (const block of blocks.slice().sort((a,b) => yCenter(a.region)-yCenter(b.region))) {
    const previous = rows.at(-1);
    if (previous && Math.abs(previous.center-yCenter(block.region)) < Math.min(previous.height,block.region.height)*.55) {
      previous.blocks.push(block);
    } else {
      rows.push({center:yCenter(block.region),height:block.region.height,blocks:[block]});
    }
  }
  return rows.flatMap(row=>{
    const groups: TextBlock[][] = [];
    for (const block of row.blocks.sort((a,b)=>a.region.x-b.region.x)) {
      const last = groups.at(-1);
      if (!last || findPrice(last.map(item=>item.text).join(' ')) && /^[\p{L}]/u.test(block.text.trim()) &&
        findPrice(block.text) && !findPeriods(block.text).length) groups.push([block]);
      else last.push(block);
    }
    return groups.map(line=>({text:line.map(item=>item.text).join(' '),region:line.map(item=>item.region).reduce(mergeRegions)}));
  });
}

function separation(label: Region, field: Region) {
  const dx = Math.max(0, label.x-(field.x+field.width), field.x-(label.x+label.width));
  const dy = Math.max(0, label.y-(field.y+field.height), field.y-(label.y+label.height));
  if (vertical(label)) {
    const atFoot = Math.abs(label.y+label.height-yCenter(field));
    return Math.hypot(dx,dy) + .24*atFoot + .20*Math.abs(xCenter(label)-xCenter(field));
  }
  return Math.hypot(dx,dy) + .25*Math.abs(yCenter(label)-yCenter(field));
}

function ranked<T>(input: T[], distance: (item:T)=>number, limit: number) {
  return input.map(candidate=>({candidate,distance:distance(candidate)})).filter(item=>item.distance<limit)
    .sort((a,b)=>a.distance-b.distance);
}

function anchoredField(block: TextBlock, names: TextBlock[], competitors: TextBlock[], distance = separation) {
  const [first,second] = ranked(names,name=>distance(name.region,block.region),.10);
  if (!first || (second && second.distance-first.distance < Math.max(.008,first.distance*.19))) return null;
  const [best,other] = ranked(competitors,candidate=>distance(first.candidate.region,candidate.region),.10);
  if (best?.candidate !== block || (other && other.distance-best.distance < .006)) return null;
  return first.candidate;
}

const brand = /^(?:寿司郎|sushiro|スシロー)$/iu;
const dateHeading = /活动(?:日期|期间|时间|有效期)|販売期間|キャンペーン期間|有效期/u;
const roleNoise = /第\s*[一二三四五六七\d]+\s*[弹彈]|活动|折扣|限时|红盘|白碟|仅限门店|数量|售完|贩售|请咨询|门店|详情|￥\s*$/u;
const foodEnding = /寿司|刺身|卷|握り|鮨|拉面|啦面|ラーメン|天妇罗|天麩羅|天ぷら|手卷|軍艦|军舰|沙拉|茶碗蒸|唐揚|章鱼|鮑|鲍|虾|蟹|鲹|鲭|鲷|鮪|鳗|鱼|魚|貝|ハマチ|マグロ|ビール|红茶|清酒|汁物|甜汤|ドリンク|五花/u;
const currencyOnly = /^(?:元|円|人民币|日元|CNY|RMB|JPY)$/iu;

export function looksLikePoster(blocks: TextBlock[]) {
  const dates = blocks.filter(item => findPeriods(item.text).length).length;
  const tall = blocks.filter(item => vertical(item.region)).length;
  const prices = blocks.filter(item => findPrice(item.text) || currencyOnly.test(item.text.trim())).length;
  return (blocks.length >= 22 && (dates >= 2 || tall >= 5))
    || (tall >= 4 && prices >= 3)
    || (dates >= 3 && prices >= 4);
}

function currencyDistance(number: Region, currency: Region) {
  const dx = xCenter(currency)-xCenter(number);
  const dy = yCenter(currency)-yCenter(number);
  if (dx < -.013 || dx > .11 || Math.abs(dy) > Math.max(.025,number.height*.7)) return Infinity;
  return Math.max(0,Math.abs(dx)-(number.width+currency.width)/2) + Math.abs(dy)*1.7;
}

function pairPrintedPrices(numbers: TextBlock[], currencies: TextBlock[]) {
  return currencies.flatMap(currency=>{
    const [best,other] = ranked(numbers,number=>currencyDistance(number.region,currency.region),.07);
    if (!best || (other && other.distance-best.distance < .014)) return [];
    const [reverse] = ranked(currencies,item=>currencyDistance(best.candidate.region,item.region),.07);
    if (reverse?.candidate !== currency) return [];
    return [{text:best.candidate.text+' '+currency.text,region:mergeRegions(best.candidate.region,currency.region)}];
  });
}

function visibleOverallPeriods(blocks: TextBlock[]) {
  const dateBlocks = blocks.filter(block=>findPeriods(block.text).length);
  const headings = blocks.filter(block=>dateHeading.test(block.text) || /^活动$/u.test(block.text) &&
    blocks.some(other=>/^日期$/u.test(other.text) && Math.abs(other.region.x-block.region.x)<.07 &&
      Math.abs(yCenter(other.region)-yCenter(block.region))<.07));
  return combineBlocks(headings.flatMap(heading=>dateBlocks.filter(block=>
    heading===block || Math.abs(yCenter(block.region)-yCenter(heading.region))<.038 &&
      block.region.x>=heading.region.x && block.region.width>.09)))
    .sort((a,b)=>a.region.y-b.region.y)
    .map(block=>({text:'活动日期: '+findPeriods(block.text).join('、'),region:block.region}));
}

function relevantDate(period: string, overall: string[]) {
  if (!overall.length) return true;
  const calendar = (value: string) => [...value.matchAll(/(\d{1,2})月(\d{1,2})/gu)]
    .flatMap(([,m,d])=>Number(m)>=1 && Number(m)<=12 && Number(d)>=1 && Number(d)<=31?[Number(m)*32+Number(d)]:[]);
  const days = calendar(period);
  if (!days.length) return true;
  return overall.some(value=>{
    const [first,last] = calendar(value);
    if (!first || !last) return false;
    return days.every(day=>last>=first ? day>=first && day<=last : day>=first || day<=last);
  });
}

function mergeNameColumns(names: TextBlock[], labels: TextBlock[]) {
  return names.map(name=>{
    if (!vertical(name.region)) return name;
    const [modifier] = ranked(labels,label=>{
      const dx = xCenter(label.region)-xCenter(name.region);
      const aligned = overlap(name.region.y,name.region.height,label.region.y,label.region.height);
      return vertical(label.region) && dx>.009 && aligned>Math.min(name.region.height,label.region.height)*.55 ? dx : Infinity;
    },.044);
    return modifier ? {text:modifier.candidate.text+name.text,region:mergeRegions(name.region,modifier.candidate.region)} : name;
  });
}

function visibleNames(names: TextBlock[]) {
  return names.filter(name=>!names.some(other=>{
    if (name===other) return false;
    if (Math.abs(xCenter(name.region)-xCenter(other.region))>.014) return false;
    const shared=overlap(name.region.y,name.region.height,other.region.y,other.region.height);
    const neighbor=Math.abs(yCenter(name.region)-yCenter(other.region))<.016;
    if (neighbor && shared>Math.min(name.region.height,other.region.height)*.55 &&
      (other.confidence ?? .9)-(name.confidence ?? .9)>.14) return true;
    const gap=Math.max(0,name.region.y-other.region.y-other.region.height);
    return vertical(other.region) && other.text.length>name.text.length && other.text.endsWith(name.text) &&
      name.region.y>=other.region.y && gap<.013;
  }));
}

function separateVerticalCurrency(block: TextBlock): TextBlock[] {
  const text=repairMenuOcr(block.text.normalize('NFKC').trim());
  const normalized={...block,text};
  if (!vertical(block.region) || !/^.{3,}[元円]$/u.test(text) || findPrice(text)) return [normalized];
  const box=block.region, tail=box.height/text.length;
  return [
    {...normalized,text:text.slice(0,-1),region:{...box,height:box.height-tail}},
    {...normalized,text:text.slice(-1),region:{...box,y:box.y+box.height-tail,height:tail}},
  ];
}

export function posterLines(input: TextBlock[]): SourceLine[] {
  const blocks = combineBlocks(input.flatMap(separateVerticalCurrency))
    .filter(block=>block.text && (!sourceNoise.test(block.text) || brand.test(block.text)));
  const general = visibleOverallPeriods(blocks);
  const overall = general.flatMap(line=>findPeriods(line.text));
  const brandNames = blocks.filter(block=>brand.test(block.text)).slice(0,1);
  const periods: TextBlock[] = [];
  const prices: TextBlock[] = [];
  const numbers: TextBlock[] = [];
  const currencies: TextBlock[] = [];
  const names: TextBlock[] = [];
  const modifiers: TextBlock[] = [];
  for (const block of blocks) {
    if (brand.test(block.text) || dateHeading.test(block.text) || roleNoise.test(block.text)) continue;
    const date = findPeriods(block.text);
    if (date.length && !/[\p{L}]/u.test(stripPeriods(block.text))) {
      const accepted = date.filter(period=>!overall.includes(period) && relevantDate(period,overall));
      if (accepted.length) periods.push({...block,text:accepted.join('、')});
      continue;
    }
    if (parseAmount(block.text)!==null) {
      if ((block.confidence ?? 1)>=.72) numbers.push(block);
      continue;
    }
    if (currencyOnly.test(block.text)) {
      currencies.push(block);
      continue;
    }
    const withoutDates = stripPeriods(block.text);
    const quote = findPrice(withoutDates);
    const label = quote ? withoutDates.slice(0,quote.start)+withoutDates.slice(quote.end) : withoutDates;
    if (quote && !/[\p{L}]/u.test(label)) {
      prices.push(block);
      continue;
    }
    if (!quote && /(?:风味|風味|蓝鳍|藍鰭|鮪|鲔)$/u.test(block.text) && vertical(block.region)) {
      modifiers.push(block);
      continue;
    }
    if (block.text.replace(/[^\p{L}]/gu,'').length < 2 || !readDishLine(block.text) || (!findConcepts(block.text).some(concept=>concept.term.length>=2) && !foodEnding.test(block.text))) continue;

    const localDate=date.filter(period=>relevantDate(period,overall)).join('、');
    names.push({...block,text:withoutDates.trim()+(localDate?' '+localDate:'')});
  }

  const labels = visibleNames(mergeNameColumns(names,modifiers));
  const quotes = combineBlocks([...prices,...pairPrintedPrices(numbers,currencies)]);
  const priceLinks = new Map<TextBlock,TextBlock>();
  for (const price of quotes) {
    const name = anchoredField(price,labels.filter(block=>!findPrice(stripPeriods(block.text))),quotes);
    if (name) priceLinks.set(name,price);
  }
  const dates = new Map<TextBlock,TextBlock>();
  const dateDistance = (label: Region,field: Region) =>
    vertical(label) && vertical(field) && overlap(label.y,label.height,field.y,field.height)>Math.min(label.height,field.height)*.4
      ? Math.abs(xCenter(label)-xCenter(field)) : separation(label,field);
  for (const period of periods) {
    const name = anchoredField(period,labels.filter(block=>!findPeriods(block.text).length),periods,dateDistance);
    if (name) dates.set(name,period);
  }
  return [...brandNames,...general,...labels
    .sort((a,b)=>Math.round(yCenter(a.region)*12)-Math.round(yCenter(b.region)*12) || a.region.x-b.region.x)
    .map(name=>{
      const price = priceLinks.get(name), date = dates.get(name);
      const components = [name,...(price?[price]:[]),...(date?[date]:[])];
      return {text:components.map(item=>item.text).join(' '),region:components.map(item=>item.region).reduce(mergeRegions)};
    })];
}

export function combineBlocks(input: TextBlock[]) {
  const sequence = input.slice().sort((a,b)=>{
    const letters = (block:TextBlock)=>block.text.replace(/[^\p{L}\d]/gu,'').length;
    return (letters(b)-letters(a))*.022 + (b.confidence ?? .9)-(a.confidence ?? .9);
  });
  const result: TextBlock[] = [];
  for (const block of sequence) {
    const box = block.region;
    const duplicate = result.some(existing=>{
      const other = existing.region;
      const area = overlap(box.x,box.width,other.x,other.width)*overlap(box.y,box.height,other.y,other.height);
      const smaller = Math.min(box.width*box.height,other.width*other.height);
      if (area/Math.max(.0000001,smaller)<.65) return false;
      const left = existing.text.replace(/\s/g,''), right = block.text.replace(/\s/g,'');
      if (left.includes(right) || right.includes(left)) return vertical(box)===vertical(other);
      return area/Math.max(box.width*box.height,other.width*other.height)>.55 &&
        Math.abs(left.length-right.length)<=2;
    });
    if (!duplicate) result.push(block);
  }
  return result;
}
