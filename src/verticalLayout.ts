import { menuGroup, mergeRegions, sourceNoise, type Region, type SourceLine } from './menuDocument';
import { findPrice } from './money';
import { repairMenuOcr } from './proofreading';
import { type TextBlock } from './posterLayout';

type Size = {width: number; height: number};
type Point = [number, number];
export type VerticalFrame = Size & {
  horizontal: number; vertical: number; left: number; top: number;
  heading: number; headingHeight: number;
};

const centerX = (region: Region) => region.x + region.width / 2;
const centerY = (region: Region) => region.y + region.height / 2;
const median = (values: number[]) => values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
const courseHeader = (text: string) => menuGroup(text, true);
const hanName = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・、\s]{1,32}$/u;

function endpoints(block: TextBlock, size: Size): [Point, Point] | null {
  if (!block.corners || block.corners.length !== 4) return null;
  const corners = block.corners.slice().sort((a,b)=>a[1]-b[1]);
  const mean = (a: Point,b: Point): Point => [(a[0]+b[0])*size.width/2,(a[1]+b[1])*size.height/2];
  return [mean(corners[0],corners[1]),mean(corners[2],corners[3])];
}

export function findVerticalFrame(blocks: TextBlock[], size: Size): VerticalFrame | null {
  const anchors = blocks.filter(block => courseHeader(block.text) &&
    block.region.height * size.height > 1.15 * block.region.width * size.width).map(block=>({
      block, x:centerX(block.region)*size.width, y:centerY(block.region)*size.height,
    }));
  if (anchors.length < 4) return null;
  const headingHeight = median(anchors.map(anchor=>anchor.block.region.height*size.height));
  const tolerance = headingHeight * .36;
  let best: typeof anchors = [];
  for (const a of anchors) for (const b of anchors) {
    if (b.x-a.x < size.width*.30) continue;
    const slope = (b.y-a.y)/(b.x-a.x);
    if (Math.abs(slope) > .72) continue;
    const aligned = anchors.filter(c=>Math.abs(c.y-a.y-slope*(c.x-a.x)) < tolerance);
    if (aligned.length > best.length) best = aligned;
  }
  if (best.length < 4) return null;
  const horizontal = median(best.flatMap(a=>best.flatMap(b=>b.x-a.x > size.width*.24 ? [(b.y-a.y)/(b.x-a.x)] : [])));
  const heading = median(best.map(a=>a.y-horizontal*a.x));
  const tilts = blocks.flatMap(block=>{
    const edge = endpoints(block,size);
    if (!edge || (block.confidence ?? 1) < .65 ||
        block.region.height*size.height < 1.15*block.region.width*size.width ||
        edge[1][1]-edge[0][1] < headingHeight*.45) return [];
    const row = centerY(block.region)*size.height-horizontal*centerX(block.region)*size.width;
    return row >= heading-tolerance && row <= heading+size.height*.19
      ? [(edge[1][0]-edge[0][0])/(edge[1][1]-edge[0][1])] : [];
  });
  const measuredTilt = median(tilts);
  const vertical = Math.abs(measuredTilt+horizontal) < .12 ? -.70*horizontal+.30*measuredTilt : measuredTilt;
  if (!Number.isFinite(vertical) || Math.abs(vertical) > .75 || Math.abs(horizontal*vertical) > .45) return null;
  const top = Math.floor(heading-Math.max(headingHeight*.48,size.height*.025));
  const columns = best.map(a=>a.x-vertical*a.y);
  const left = Math.floor(Math.min(...columns)-size.width*.12);
  return {horizontal,vertical,left,top,heading:heading-top,headingHeight,
    width:Math.ceil(Math.max(...columns)-left+size.width*.085),height:Math.ceil(heading-top+size.height*.36)};
}

export function originalRegion(region: Region, frame: VerticalFrame, size: Size): Region {
  const determinant = 1 - frame.horizontal*frame.vertical;
  const corners = [region.x,region.x+region.width].flatMap(x=>[region.y,region.y+region.height].map(y=>{
    const u=x*frame.width+frame.left, v=y*frame.height+frame.top;
    return [(u+frame.vertical*v)/determinant/size.width,(v+frame.horizontal*u)/determinant/size.height];
  }));
  const xs = corners.map(corner=>Math.max(0,Math.min(1,corner[0])));
  const ys = corners.map(corner=>Math.max(0,Math.min(1,corner[1])));
  const x = Math.min(...xs), y = Math.min(...ys);
  return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
}

function columnX(block: TextBlock, frame: VerticalFrame) {
  const edge = endpoints(block,frame);
  if (!edge || edge[1][1] === edge[0][1]) return centerX(block.region)*frame.width;
  const [first,last] = edge;
  const slope = (last[0]-first[0])/(last[1]-first[1]);
  return Math.abs(slope) < .35 ? first[0]+slope*(frame.heading-first[1]) : centerX(block.region)*frame.width;
}

function projectedBlock(block:TextBlock, frame:VerticalFrame, size:Size):TextBlock | null {
  if (!block.corners) return null;
  const corners:Point[] = block.corners.map(([x,y])=>[
    (x*size.width-frame.vertical*y*size.height-frame.left)/frame.width,
    (y*size.height-frame.horizontal*x*size.width-frame.top)/frame.height,
  ]);
  const xs = corners.map(point=>point[0]), ys = corners.map(point=>point[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  if (x<0 || y<0 || Math.max(...xs)>1 || Math.max(...ys)>1) return null;
  return {...block,corners,region:{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y}};
}

export function verticalMenuLines(blocks: TextBlock[], frame: VerticalFrame, size: Size, original: TextBlock[], alternate:TextBlock[]=[]): SourceLine[] | null {
  const tall = (block: TextBlock) => block.region.height*frame.height > 1.08*block.region.width*frame.width;
  const projected = [...original,...alternate].flatMap(block=>projectedBlock(block,frame,size) ?? []);
  const firstBand = [...blocks,...projected].filter(block=>tall(block) && Math.abs(centerY(block.region)*frame.height-frame.heading) < frame.headingHeight*.52);
  const groups = firstBand.flatMap(block=>{
    const raw = block.text.replace(/\s+/g,'');
    const name = courseHeader(/^(杭物|視物|视物)$/u.test(raw) ? '椀物' : raw);
    return name ? [{name, x:columnX(block,frame), block}] : [];
  }).filter((group,index,all)=>!all.slice(0,index).some(candidate=>Math.abs(candidate.x-group.x) < frame.width*.017))
    .sort((a,b)=>b.x-a.x);
  if (groups.length < 4) return null;
  const collectDishes = (input:TextBlock[], confidence:number) => input.flatMap(block=>{
    const start = block.region.y*frame.height;
    const label = repairMenuOcr(block.text.trim());
    return tall(block) && start > frame.heading+frame.headingHeight*.24 && start < frame.heading+frame.headingHeight*2.5 &&
      (block.confidence ?? 1) >= confidence && hanName.test(label) && !sourceNoise.test(label)
      ? [{text:label, x:columnX(block,frame), block}] : [];
  });
  const dishes = collectDishes(blocks,.32);
  for (const dish of collectDishes(projected,.46)) {
    const previous = dishes.findIndex(candidate=>Math.abs(candidate.x-dish.x) < frame.width*.021);
    if (previous < 0) dishes.push(dish);
    else if (dish.text !== dish.block.text.trim() &&
      dish.text.length > dishes[previous].text.length) dishes[previous]=dish;
  }
  dishes.sort((a,b)=>b.x-a.x);
  if (dishes.length < groups.length) return null;

  const brandedTitle = original.find(block=>/^[\p{Script=Han}]{2,14}\s*[·・]?\s*omakase$/iu.test(block.text.trim()));
  const restaurant = brandedTitle?.text.match(/^[\p{Script=Han}]+/u)?.[0];
  const lines: SourceLine[] = restaurant ? [{text:'店名：'+restaurant,region:brandedTitle?.region}] : [];
  lines.push({text:restaurant ? 'Omakase' : '主厨菜单'});
  const at = (block: TextBlock) => originalRegion(block.region,frame,size);
  const allowance = Math.min(frame.headingHeight*.31,frame.width*.018);
  const assignment = new Map<typeof groups[number],typeof dishes>();
  for (const dish of dishes) {
    const group = groups.filter(candidate=>candidate.x+allowance >= dish.x).at(-1) ?? groups[0];
    const collected = assignment.get(group) ?? [];
    collected.push(dish);
    assignment.set(group,collected);
  }
  for (const group of groups) {
    const collected = assignment.get(group);
    if (!collected?.length) continue;
    lines.push({text:group.name,region:at(group.block)},
      ...collected.map(dish=>({text:dish.text,region:at(dish.block)})));
  }

  const footer = blocks.filter(block=>centerY(block.region)*frame.height > frame.heading+frame.headingHeight*3);
  const pairingLabel = footer.find(block=>/佐餐酒/u.test(block.text));
  const pairing = pairingLabel && footer.find(block=>
    (block === pairingLabel || /另加|加价/u.test(block.text) &&
      Math.abs(centerY(block.region)-centerY(pairingLabel.region))*frame.height < frame.headingHeight*.5 &&
      Math.abs(centerX(block.region)-centerX(pairingLabel.region)) < .35) &&
    findPrice(block.text)?.price.unit === '位');
  const price = pairing && findPrice(pairing.text);
  if (pairingLabel && pairing && price) {
    const choices = blocks.filter(block=>block !== pairing &&
      Math.abs(centerY(block.region)-centerY(pairing.region))*frame.height < frame.headingHeight &&
      Math.abs(centerX(block.region)-centerX(pairing.region)) < .30 &&
      /^(?:(?:起泡酒|清酒|柚子酒|梅酒|日本酒|红酒|白葡萄酒)\s*)+$/u.test(block.text.trim()))
      .sort((a,b)=>a.region.x-b.region.x);
    const names = choices.flatMap(block=>block.text.match(/起泡酒|清酒|柚子酒|梅酒|日本酒|红酒|白葡萄酒/gu) ?? []);
    const name = '佐餐酒' + (names.length ? '（'+[...new Set(names)].join('、')+'）' : '');
    const region = choices.map(at).reduce(mergeRegions,mergeRegions(at(pairing),at(pairingLabel)));
    const order = pairing.text.normalize('NFKC');
    lines.push({text:'加点'},{text:name + ' ' + order.slice(price.start,price.end),region,
      portion:/[三3]\s*杯/u.test(order) ? '3杯' : undefined});
  }
  return lines;
}
