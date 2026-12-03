import { menuGroup, mergeRegions, type Region, type SourceLine } from './menuDocument';
import { repairBilingualOcr } from './proofreading';
import { findPrice, normalizeUnit, parseAmount } from './money';
import { joinRows, type TextBlock } from './posterLayout';

type Quote = { region:Region; amount:number; unit:string; currency:string };
export type PriceColumn = { left:number; right:number; top:number; bottom:number; matches:number };

const middle = (region:Region) => region.y+region.height/2;
const yenColumn = /^[¥vV]\s*(\d[\d,]*(?:\.\d{1,2})?)\s*([^\s]{0,4})$/u;
const bareColumn = /^(\d[\d,]*(?:\.\d{1,2})?)\s*([^\s]{0,3})$/u;

function readQuote(block:TextBlock,allowBare:boolean):Quote|null {
  const text=block.text.normalize('NFKC').trim().replace(/\s[○◯oO•]+$/u,'');
  const explained=findPrice(text);
  if (explained && explained.start===0 && !/[^\s○◯oO•]/u.test(text.slice(explained.end))) {
    return {region:block.region,amount:explained.price.amount,unit:explained.price.count && explained.price.count>1
      ? String(explained.price.count)+explained.price.unit : explained.price.unit,currency:explained.price.currency ?? '¥'};
  }
  const raw=yenColumn.exec(text) ?? (allowBare?bareColumn.exec(text):null);
  if(!raw || (!allowBare && !text.startsWith('¥')))return null;
  const amount=parseAmount(raw[1]);
  if(amount===null)return null;
  const unit=normalizeUnit(raw[2]);
  if(!/^(?:|只|片|份|位|个|盘|杯|碗|贯|串|条|枚|件|套|皿|点|碟|本|人前)$/u.test(unit) && !/^[A-Za-z]{1,2}$/u.test(raw[2]) &&
    !(text.startsWith('¥') && explained?.price.amount===amount)) return null;
  return {region:block.region,amount,unit:/^(?:[12]?(?:只|片|份|位|个|盘|杯|碗|贯|串|条|枚|件|套|皿|点|碟|本)|人前)$/u.test(unit)?unit:'',currency:'¥'};
}

export function findPriceColumn(blocks:TextBlock[]):PriceColumn|null {
  const standard=blocks.flatMap(block=>{
    const price=readQuote(block,false);
    return price && block.region.x>=.36 && block.region.width<=.23 ? [price]:[];
  });
  let best:PriceColumn|null=null;
  for(const anchor of standard){
    const nearby=standard.filter(quote=>Math.abs(quote.region.x-anchor.region.x)<.045);
    const pricedRows=new Set(nearby.filter(quote=>blocks.some(block=>
      block.region.x+block.region.width*.65 < quote.region.x && /[\p{L}]/u.test(block.text) &&
      Math.abs(middle(block.region)-middle(quote.region))<.018
    )).map(quote=>Math.round(middle(quote.region)*85)));
    if(pricedRows.size<5 || pricedRows.size<nearby.length*.65 || (best && pricedRows.size<=best.matches))continue;
    best={
      left:Math.min(...nearby.map(quote=>quote.region.x)),
      right:Math.max(...nearby.map(quote=>quote.region.x+quote.region.width)),
      top:Math.min(...nearby.map(quote=>quote.region.y)),
      bottom:Math.max(...nearby.map(quote=>quote.region.y+quote.region.height)),
      matches:pricedRows.size,
    };
  }
  return best && best.matches>=standard.length*.65 ? best : null;
}

const priceText = ({amount,unit,currency}:Quote) =>
  (currency==='¥'?'¥'+amount:amount+' '+currency)+(unit?'／'+unit:'');

const plainName = (line:SourceLine) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Latin}]{2}/u.test(line.text);

export function layoutPriceColumn(blocks:TextBlock[], column:PriceColumn, additionalPrices:TextBlock[]=[]):SourceLine[] {
  const leftSide=(block:TextBlock)=>block.region.x+block.region.width*.64<column.left-.01 &&
    (!/^[A-Za-z0-9○◯•]+$/u.test(block.text.trim()) || block.text.trim().length>2);
  const names=joinRows(blocks.filter(leftSide)).filter(plainName);
  for(const earlier of joinRows(additionalPrices.filter(leftSide))){
    const group=menuGroup(earlier.text,true);
    const region=earlier.region;
    if(!region || !group || names.some(line=>line.region && Math.abs(middle(line.region)-middle(region))<.014))continue;
    names.push({...earlier,text:group});
  }
  names.sort((a,b)=>(a.region?.y ?? 0)-(b.region?.y ?? 0));
  const quotable=(input:TextBlock[])=>input.flatMap(block=>{
    if(block.region.x<column.left-.02 || block.region.x>column.left+.055 || block.region.x+block.region.width>column.right+.045)return [];
    const quote=readQuote(block,true);
    return quote?[quote]:[];
  });
  const prices=quotable(blocks);
  const extra=quotable(additionalPrices);
  const quotes=prices.map(price=>{
    const sameRow=extra.filter(candidate=>candidate.amount===price.amount &&
      Math.abs(middle(candidate.region)-middle(price.region))<.013);
    const units=new Set(sameRow.map(candidate=>candidate.unit).filter(Boolean));
    const unit=price.unit || (units.size===1?[...units][0]:'');
    return {...price,unit};
  });
  for(const candidate of extra) {
    if(!quotes.some(quote=>Math.abs(middle(quote.region)-middle(candidate.region))<.017))quotes.push(candidate);
  }

  const optionsFor=(region:Region, candidates:Quote[])=>candidates.map(quote=>({
    quote,gap:Math.abs(middle(region)-middle(quote.region)),
  })).filter(item=>item.gap<.022).sort((a,b)=>a.gap-b.gap);
  return names.map(line=>{
    const region=line.region;
    const name=repairBilingualOcr(line.text);
    if(!region || findPrice(line.text))return {...line,text:name};
    const [choice,runnerUp]=optionsFor(region,quotes);
    if(!choice || (runnerUp && runnerUp.gap-choice.gap<.004))return {...line,text:name};
    const closer=names.some(other=>other!==line && other.region &&
      Math.abs(middle(other.region)-middle(choice.quote.region))<choice.gap+.003);
    if(closer)return {...line,text:name};
    return {text:name+' '+priceText(choice.quote),region:mergeRegions(region,choice.quote.region)};
  });
}
