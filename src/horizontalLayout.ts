import { sourceNoise, type Region, type SourceLine } from './menuDocument';
import { findPrice } from './money';
import { joinRows, type TextBlock } from './posterLayout';
import { cleanScanLabel, isCountField, isIncludedLabel, isScanNoise, menuTextBlocks, normalizeScanText, structuredLine, visualRow } from './scanText';

const right = (box: Region) => box.x+box.width;
const yCenter = (box: Region) => box.y+box.height/2;
const sameRow = (a: Region,b: Region) => Math.abs(yCenter(a)-yCenter(b)) < Math.min(a.height,b.height)*.62;

function signpostedPrice(block: TextBlock) {
  const text = normalizeScanText(block.text);
  const quote = findPrice(text);
  return quote && quote.start === 0 && quote.end === text.length;
}

function panelLayout(blocks: TextBlock[]) {
  const prices = blocks.filter(signpostedPrice);
  const names = blocks.filter(block=>{
    const text = cleanScanLabel(normalizeScanText(block.text));
    return !sourceNoise.test(text) && !isCountField(text) && !isIncludedLabel(text) &&
      !findPrice(text) && /[\p{L}].*[\p{L}]/u.test(text);
  });
  const gaps = prices.flatMap(first=>{
    if (!names.some(name=>right(name.region)<first.region.x+.012 && sameRow(name.region,first.region))) return [];
    const neighbor = names.filter(name=>name.region.x>right(first.region)+.017 && sameRow(name.region,first.region))
      .sort((a,b)=>a.region.x-b.region.x)[0];
    if (!neighbor || !prices.some(second=>second.region.x>=right(neighbor.region)-.009 && sameRow(second.region,neighbor.region))) return [];
    return [{start:right(first.region)+.003,end:neighbor.region.x-.003,band:first.region}];
  });
  let best: {divider:number; rows:number; gap:number} | null = null;
  for (const interval of gaps) {
    const divider = (interval.start+interval.end)/2;
    const rows: Region[] = [];
    for (const gap of gaps) {
      if (gap.start<=divider && divider<=gap.end && !rows.some(previous=>sameRow(gap.band,previous))) rows.push(gap.band);
    }
    const gap = interval.end-interval.start;
    if (rows.length>=2 && (!best || rows.length>best.rows || rows.length===best.rows && gap>best.gap))
      best={divider,rows:rows.length,gap};
  }
  if (!best) return [blocks];
  const {divider} = best;
  // Headers spanning the gutter retain their reading order above both lists.
  const firstPair = Math.min(...gaps.filter(gap=>gap.start<=divider && divider<=gap.end).map(gap=>gap.band.y));
  const shared = blocks.filter(block=>block.region.x<divider && right(block.region)>divider &&
    block.region.y+block.region.height<firstPair);
  const local = blocks.filter(block=>!shared.includes(block));
  return [shared,local.filter(block=>block.region.x<divider),local.filter(block=>block.region.x>=divider)];
}

export function horizontalMenuLines(input: TextBlock[]): SourceLine[] {
  const blocks = menuTextBlocks(input);
  return panelLayout(blocks).flatMap(panel=>joinRows(panel).flatMap(line=>{
    const row = visualRow(line);
    if ((!row.label && !row.price) || isScanNoise(row.label) || sourceNoise.test(row.label)) return [];
    return [structuredLine(row)];
  }));
}
