import { findConcepts } from './catalog';
import { findPrice, type MenuPrice } from './money';
import type { MenuRecord } from './menus';
import { applySuggestion, suggestProofreading } from './proofreading';

export type Region = { x: number; y: number; width: number; height: number };
export type SourceLine = { text: string; region?: Region; portion?: string; offerPrice?: MenuPrice; setHeading?: true };
export type Dish = { id: string; name: string; group: string; price: MenuPrice | null; period?: string; condition?: string; region?: Region; portion?: string };
export type Section = { id: string; kind: 'set' | 'items' | 'extras'; title: string; price: MenuPrice | null; offerPrice?: MenuPrice | null; dishes: Dish[] };
export type MenuDocument = {
  kind: 'document'; id: string; title: string; restaurant: string; branch: string; menuDate: string; notes: string;
  time: number; updatedAt: number; viewedAt: number | null; favoriteAt: number | null;
  sections: Section[]; period: string; image?: Blob; sourceText: string; handwritten: boolean; confirmed: boolean;
};

export const makeId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8,'0')).join('');
export const makeSection = (kind: Section['kind'], title: string, price: MenuPrice | null = null): Section =>
  ({ id:makeId(), kind, title, price, dishes:[] });
export const makeDish = (name: string, group = '', price: MenuPrice | null = null): Dish =>
  ({ id:makeId(), name, group, price });
export const hasDishes = (menu: MenuDocument) => menu.sections.some(section => section.dishes.length > 0);

const datePart = '(?:\\d{4}\\s*年\\s*)?\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日?';
const localDates = new RegExp(datePart + '(?:\\s*[至~～—–-]\\s*(?:' + datePart + '|\\d{1,2}\\s*日))?', 'gu');
const isoDates = /\b\d{4}-\d{2}-\d{2}\b(?:\s*[至~～—–]\s*\d{4}-\d{2}-\d{2}\b)?/gu;
export function findPeriods(text: string) {
  return [...text.matchAll(localDates), ...text.matchAll(isoDates)].map(match => match[0].replace(/\s+/g,''));
}
export const stripPeriods = (text: string) => text.replace(localDates,' ').replace(isoDates,' ');
const headers = /^(先付け?|先附|前菜|冷菜|冷盘|酒肴|温物|鮨|向付|强肴|強肴|合肴|烧物|酢物|箸休め?|菓子|八寸|椀物|吸物|お造り|造り|刺身|生鱼片|握寿司|寿司|にぎり|焼き物|烤物|焼物|煮物|揚げ物|炸物|食事|主食|汁物|甜品|甜点|水菓子|饮品|飲品|饮料|飲料|小菜|热菜)$/u;
export function menuGroup(text:string,fromImage=false) {
  const label=fromImage ? text.replace(/\s+/g,'').replace(/^(饮品|飲品|刺身)(?:O?MAKASE)$/iu,'$1') : text;
  return headers.test(label) ? label.replace(/^飲/u,'饮') : '';
}
const extrasTitle = /^(?:付费\s*)?(?:另行?\s*)?(?:可\s*)?(?:加点|追加|アラカルト|追加注文)(?:菜品|菜单|项目)?$/iu;
const setTitle = /套餐|omakase|おまかせ|お任せ|コース|(?:午间|午市|晚间|晚市|ランチ|ディナー)(?:\s*$|\s*\()/iu;
const globalDate = /活动(?:日期|期间|时间|有效期)|販売期間|キャンペーン期間|有效期/u;
const trimName = (s: string) => s.replace(/^[\s・･•\-★☆●◆「【:：]+|[\s・･•\-★☆●◆」】·:：、]+$/gu,'');
export const sourceNoise = /^(?:活动介绍|活动说明|商家介绍|品牌介绍|品牌故事|旗下餐饮品牌)|惠之选|宣传(?:口号|标题)|数量有限|售完即止|敬请期待|图片仅供|以门店|以实物|参与活动|活动门店|详情请|提供外卖|自提服务|新品上市|更多惊喜|最终解释权|本店保留|促销活动|扫码|关注公众号|(?:收藏\s*[+＋&和并]?\s*打卡|打卡\s*[享送赠])|仅限门店|冬日脂香|肥.{0,3}常诱人|^sushiro$|^fresh$/iu;

export function newMenu(options: Partial<Pick<MenuDocument, 'image' | 'sourceText' | 'handwritten'>> = {}): MenuDocument {
  const now = Date.now();
  return {
    kind:'document', id:makeId(), title:'菜单', restaurant:'', branch:'', menuDate:'', notes:'',
    time:now, updatedAt:now, viewedAt:now, favoriteAt:null, sections:[], period:'',
    sourceText:options.sourceText ?? '', image:options.image, handwritten:options.handwritten ?? false,
    confirmed:!options.handwritten,
  };
}

function correctDishName(text: string) {
  let result = text;
  for (const suggestion of suggestProofreading(text).reverse()) result = applySuggestion(result,suggestion);
  return result;
}

export function readDishLine(input: string, group = '', region?: Region): Dish | null {
  const text = input.normalize('NFKC').replace(/^\s*(?:\d{1,2}[.)、]|[-•●])\s*/, '').trim();
  if (!text || sourceNoise.test(text)) return null;
  const period = findPeriods(text).join('、');
  const content = stripPeriods(text);
  const amount = findPrice(content,true);
  const conditionIndex = content.search(/(?:仅限|仅随|只限|限随|只能随|仅适用于)[^。；]+/u);
  const condition = conditionIndex < 0 ? undefined : content.slice(conditionIndex).trim();
  const limit = conditionIndex < 0 ? content.length : conditionIndex;
  const nameText = amount && amount.start < limit
    ? content.slice(0,amount.start) + ' ' + content.slice(Math.min(amount.end,limit),limit)
    : content.slice(0,limit);
  const name = correctDishName(trimName(nameText.replace(/(?:不可单点|可单点|不能单点|仅套餐)$/u, '').replace(/\s{2,}/g,' ')));
  if (!/[\p{L}]/u.test(name) || /^[a-z\s]{1,2}$/i.test(name)) return null;
  return {...makeDish(name,group,amount?.price ?? null), period:period || undefined, region, condition};
}

export function parseDocument(lines: SourceLine[], options: Parameters<typeof newMenu>[0] = {}) {
  const menu = newMenu(options);
  let section: Section | undefined;
  let group = '';
  for (const {text:original,region,portion,offerPrice,setHeading} of lines) {
    const text = original.normalize('NFKC').trim();
    if (!text) continue;
    const named = /^(店名|餐厅|店舗|分店|菜单名|菜单名称|菜单日期|日付)\s*:\s*(.+)$/u.exec(text);
    if (named) {
      if (/店名|餐厅|店舗/u.test(named[1])) menu.restaurant = named[2];
      else if (named[1] === '分店') menu.branch = named[2];
      else if (/日期|日付/u.test(named[1])) menu.menuDate = named[2];
      else menu.title = named[2];
      continue;
    }
    if (/^(?:寿司郎|SUSHIRO|スシロー)$/iu.test(text)) {
      menu.restaurant ||= '寿司郎';
      continue;
    }
    const period = findPeriods(text);
    if (globalDate.test(text)) {
      if (period.length) menu.period ||= period.join('、');
      continue;
    }
    if (sourceNoise.test(text)) continue;
    const clean = trimName(stripPeriods(text));
    if (!clean || (!/[\p{L}]/u.test(clean) && !findPrice(clean))) {
      if (period.length && !section) menu.period ||= period.join('、');
      continue;
    }
    if (extrasTitle.test(clean) || /^(单点|单点菜单)$/u.test(clean)) {
      section = makeSection(menu.sections.some(candidate => candidate.kind === 'set') ? 'extras' : 'items', clean);
      menu.sections.push(section);
      group = '';
      continue;
    }
    if (/^(お品書き|品書き|メニュー|菜品|菜单)$/u.test(clean)) continue;
    const quotedPrice = findPrice(clean);
    const withoutPrice = quotedPrice ? trimName(clean.slice(0,quotedPrice.start) + clean.slice(quotedPrice.end)) : clean;
    const packageLabel = setTitle.test(withoutPrice) || /^(?:午间|午市|晚间|晚市|ランチ|ディナー|主厨菜单|厨师发办)$/u.test(withoutPrice);
    const pricedPackage = quotedPrice && /(?:套餐|コース|御献立)$/u.test(withoutPrice);
    if (setHeading || packageLabel && (pricedPackage || !findConcepts(withoutPrice).length ||
      /^(?:午间|晚间|主厨|おまかせ|omakase)/iu.test(withoutPrice))) {
      section = makeSection('set', withoutPrice || '套餐', quotedPrice?.price ?? null);
      if (offerPrice) section.offerPrice = offerPrice;
      menu.sections.push(section);
      if (menu.title === '菜单') menu.title = '主厨菜单';
      group = '';
      continue;
    }
    if (quotedPrice && (!withoutPrice || /^(?:标价|价格|每位|お一人様)$/u.test(withoutPrice)) && section?.kind === 'set' && !section.price && !section.dishes.length) {
      section.price = quotedPrice.price;
      continue;
    }
    const groupMatch = /^([^:：]+)[:：]\s*(.+)$/u.exec(clean);
    const standalone=menuGroup(clean,!!region);
    const inline=groupMatch ? menuGroup(groupMatch[1],!!region) : '';
    if(standalone || inline)group=standalone || inline;
    if(standalone)continue;
    const dish = readDishLine(inline ? text.slice(text.indexOf(':') + 1) : text,group,region);
    if (!dish) continue;
    if (!section) {
      section = makeSection('items','单点');
      menu.sections.push(section);
    }
    section.dishes.push(portion ? {...dish, portion} : dish);
  }
  menu.sections = menu.sections.filter(section => section.dishes.length || section.kind === 'set');
  if (!menu.sections.length) menu.sections.push(makeSection('items','菜单'));
  if (menu.sections.length === 1 && menu.sections[0].kind === 'set' && menu.title === '主厨菜单') menu.title = menu.sections[0].title;
  return menu;
}

export const textLines = (text: string) => text.split(/\r?\n/).map(line => ({text:line}));

export function toDocument(record: MenuRecord | MenuDocument): MenuDocument {
  if (record.kind === 'document') return record;
  const menu = parseDocument(textLines(record.text),{ sourceText:record.text });
  menu.id = record.id;
  menu.time = menu.updatedAt = menu.viewedAt = record.time;
  if (record.kind === 'draft') {
    menu.confirmed = false;
    menu.handwritten = true;
    menu.title = '菜单草稿';
  } else {
    const legacyPrices = new Map(record.rows.map(row => [readDishLine(row.raw)?.name,row.price]));
    for (const dish of menu.sections.flatMap(section => section.dishes)) {
      const old = legacyPrices.get(dish.name);
      if (old && !dish.price) dish.price = {amount:old.amount,currency:old.currency,unit:old.unit ?? '',count:old.count};
    }
  }
  return menu;
}

export function mergeRegions(a: Region, b: Region): Region {
  const x = Math.min(a.x,b.x), y = Math.min(a.y,b.y);
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};
}
