import { findPrice, normalizeUnit } from './money';
import { repairMenuOcr } from './proofreading';
import type { SourceLine } from './menuDocument';
import type { TextBlock } from './posterLayout';

const checkoutLabel = /^(?:加入购物车|立即(?:团购|购买|下单|抢购)|马上(?:团购|购买|下单)|去结算|下单购买)$/u;
const discountLabel = /^(?:折后(?:价)?|券后(?:价)?|优惠后(?:价)?|到手价|团购价|实付(?:价)?)(?:\s|:|¥|\d|$)/u;
const badge = /^(?:推荐菜|人气菜|热卖|畅销|销量|已售|好评|榜单)(?:\s*(?:TOP|NO\.?|第)?\s*[.#]?\s*\d+|[:\s]*\d+\+?份?)?$/iu;
const interfaceLabel = /^(?:门店|门店详情|商家信息|商家介绍|品牌介绍|品牌故事|活动介绍|活动说明|购买须知|使用须知|预约须知|适用门店|营业时间|全部评价|查看详情|查看更多|查看菜单|联系商家|分享|收藏|搜索|原价|门市价|价格|価格|总价|总计|小计|单价|数量|份量|小份|大份)$/u;
const promotionalText = /^(?:欢迎光临|敬请期待|敬请关注|扫码(?:即|领|查看|关注|预约)|关注(?:我们|公众号)|详情(?:请见|咨询)|温馨提示|预约电话|订座电话|活动规则|活动介绍|品牌故事)\s*[:!！。]?|(?:敬请关注|欢迎光临|敬请期待|到店有礼|图片仅供参考|详情请咨询)[!！。]*$/u;
const systemLabel = /^(?:\d{1,2}:\d{2}(?:\s*(?:AM|PM))?|(?:[45]G\s*){1,3}|(?:第\s*)?\d+\s*页|\d+\s*台|[-○◯●«»‹›<>]+)$/iu;
const quantity = '(?:人前|份|片|贯|貫|只|隻|位|人|个|個|杯|盘|盤|碟|枚|串|皿|本|套)';
const parenthesizedPortion = new RegExp('\\(\\s*(\\d{1,3})\\s*('+quantity+')\\s*\\)$','u');
const separatePortion = new RegExp('\\s+(\\d{1,3})\\s*('+quantity+')$','u');
const countField = new RegExp('^\\d{1,3}\\s*'+quantity+'$','u');
const includedLabel = /\s*(?:套餐[内內]已含|套餐已含|套餐[内內]|已包含|已含|套餐包含|コースに含む|included)\s*$/iu;

export const normalizeScanText = (text: string) => text.normalize('NFKC').trim();
export const isCheckout = (text: string) => checkoutLabel.test(normalizeScanText(text));
export const isPurchase = (text: string) => isCheckout(text) && !/^加入购物车$/u.test(normalizeScanText(text));
export const isDiscountLabel = (text: string) => discountLabel.test(normalizeScanText(text));
export const isIncludedLabel = (text: string) => includedLabel.test(normalizeScanText(text)) &&
  !normalizeScanText(text).replace(includedLabel,'');
export const isCountField = (text: string) => {
  const value = normalizeScanText(text);
  return parenthesizedPortion.exec(value)?.index===0 || countField.test(value);
};

export function isScanNoise(text: string) {
  const value=normalizeScanText(text);
  return checkoutLabel.test(value) || discountLabel.test(value) || badge.test(value) ||
    interfaceLabel.test(value) || promotionalText.test(value) || systemLabel.test(value);
}

export function menuTextBlocks(blocks: TextBlock[]) {
  return blocks.filter(block=>!isScanNoise(block.text));
}

// Separators make a trailing shopping badge distinct from a name printed with the same words.
const trailingBadge = /(?:\s+|\s*[>〉›»]\s*)(?:推荐菜|人气菜|热卖|畅销|销量|已售|好评|榜单)\s*(?:(?:TOP|NO\.?|第)?\s*[.#]?\s*\d+\+?份?)?\s*$/iu;
const chevron = /(?:\s*[>〉›»])+\s*$/u;

export function cleanScanLabel(text: string) {
  return text.replace(/^[・·･•●◦\s]+/u,'').replace(trailingBadge,'').replace(chevron,'').trim();
}

export function visualRow(line: SourceLine, allowSeparatePortion = false) {
  const text = normalizeScanText(line.text);
  const quote = findPrice(text);
  const price = quote && quote.end === text.length ? quote : null;
  const offered = (price ? text.slice(0,price.start) : text).trimEnd();
  const alreadyIncluded = includedLabel.test(offered);
  const labelAndCount = alreadyIncluded ? offered.replace(includedLabel,'').trimEnd() : offered;
  const count = parenthesizedPortion.exec(labelAndCount) ??
    (allowSeparatePortion || alreadyIncluded ? separatePortion.exec(labelAndCount) : null);
  const label = repairMenuOcr(cleanScanLabel(count ? labelAndCount.slice(0,count.index) : labelAndCount));
  const portion = line.portion ?? (count && Number(count[1]) ? Number(count[1])+normalizeUnit(count[2]) : undefined);
  return {line, label, price, priceText:price ? text.slice(price.start) : '', portion, alreadyIncluded};
}

export function structuredLine(row: ReturnType<typeof visualRow>): SourceLine {
  return {...row.line, text:(row.label+' '+row.priceText).trimEnd(), ...(row.portion ? {portion:row.portion}: {})};
}
