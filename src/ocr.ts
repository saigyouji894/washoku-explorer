import type { PaddleOCR } from '@paddleocr/paddleocr-js';
import { dealMenuLines } from './dealLayout';
import { horizontalMenuLines } from './horizontalLayout';
import { menuTextBlocks } from './scanText';
import { sourceNoise, type Region, type SourceLine } from './menuDocument';
import { findPrice } from './money';
import { looksLikePoster,posterLines,type TextBlock } from './posterLayout';
import { findPriceColumn,layoutPriceColumn,type PriceColumn } from './tableLayout';
import { findVerticalFrame,verticalMenuLines,type VerticalFrame } from './verticalLayout';

type BrowserOcr = Awaited<ReturnType<typeof PaddleOCR.create>>;
const engines: Partial<Record<'standard'|'detail',Promise<BrowserOcr>>> = {};
let pending = Promise.resolve();

function loadEngine(profile:'standard'|'detail'='standard'): Promise<BrowserOcr> {
  if (!engines[profile]) {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    const asset = (name: string) => new URL('ocr/' + name, base).href;
    const detailed=profile==='detail';
    engines[profile] = import('@paddleocr/paddleocr-js').then(({PaddleOCR}) => PaddleOCR.create({
      textDetectionModelName:'PP-OCRv5_mobile_det',
      textDetectionModelAsset:{url:asset('det.tar')},
      textRecognitionModelName:detailed?'PP-OCRv6_small_rec':'PP-OCRv5_mobile_rec',
      textRecognitionModelAsset:{url:asset(detailed?'v6-rec.tar':'rec.tar')},
      ortOptions:{backend:'wasm',numThreads:1},
    })).catch(error => { delete engines[profile]; throw error; });
  }
  return engines[profile];
}

export function preparePhotoRecognition() {
  return loadEngine().then(()=>undefined);
}

async function measure(file: Blob | HTMLCanvasElement) {
  if ('getContext' in file) return {width:file.width,height:file.height};
  const bitmap = await createImageBitmap(file);
  try { return {width:bitmap.width,height:bitmap.height}; }
  finally { bitmap.close(); }
}

type CropMode = 'original'|'contrast'|'enlarged';

export async function cropPhoto(file:Blob,region:Region,mode:CropMode='original'):Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const x = Math.max(0,Math.floor(region.x*bitmap.width));
    const y = Math.max(0,Math.floor(region.y*bitmap.height));
    const width = Math.min(bitmap.width-x,Math.max(1,Math.round(region.width*bitmap.width)));
    const height = Math.min(bitmap.height-y,Math.max(1,Math.round(region.height*bitmap.height)));
    if (!width || !height) throw new Error('The cropped region is empty');
    const canvas = document.createElement('canvas');
    const scale=mode==='original'?1:Math.min(region.width<.3?1.45:1.2,1900/Math.max(width,height));
    canvas.width=Math.max(1,Math.round(width*scale));
    canvas.height=Math.max(1,Math.round(height*scale));
    const context=canvas.getContext('2d');
    if(context){
      if(mode==='contrast')context.filter='grayscale(1) contrast(1.45)';
      context.drawImage(bitmap,x,y,width,height,0,0,canvas.width,canvas.height);
    }
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('Could not create image crop');
    return new File([blob],'selection.png',{type:'image/png'});
  } finally {
    bitmap.close();
  }
}

async function predict(model: BrowserOcr, file: File | HTMLCanvasElement, max: number, source: Region = {x:0,y:0,width:1,height:1}, size?: {width:number;height:number}): Promise<TextBlock[]> {
  const {width,height} = size ?? await measure(file);
  const [result] = await model.predict(file,{textDetLimitSideLen:max,textDetLimitType:'max',textDetMaxSideLimit:max});
  return (result?.items ?? []).flatMap(item => {
    const xs = item.poly.map(point => point[0]);
    const ys = item.poly.map(point => point[1]);
    const left = Math.max(0,Math.min(width,Math.min(...xs)));
    const top = Math.max(0,Math.min(height,Math.min(...ys)));
    const right = Math.max(0,Math.min(width,Math.max(...xs)));
    const bottom = Math.max(0,Math.min(height,Math.max(...ys)));
    if (!item.text.trim() || !(right > left && bottom > top)) return [];
    const corners:[number,number][] = item.poly.map(([x,y])=>[source.x+source.width*x/width,source.y+source.height*y/height]);
    return [{text:item.text,confidence:item.score,corners,region:{
      x:source.x+source.width*left/width, y:source.y+source.height*top/height,
      width:source.width*(right-left)/width,height:source.height*(bottom-top)/height,
    }}];
  });
}

function serialize<T>(job: () => Promise<T>) {
  const next = pending.then(job);
  pending = next.then(() => undefined,() => undefined);
  return next;
}

const whole={x:0,y:0,width:1,height:1};
const slices = [0,.285,.57].flatMap(y=>[0,.37].map(x=>({x,y,width:.63,height:.43})));

async function readDenseTable(file:File,column:PriceColumn,initial:TextBlock[],shouldContinue:()=>boolean) {
  const model=await loadEngine('detail');
  if(!shouldContinue())return [];
  const improved=menuTextBlocks(await predict(model,await cropPhoto(file,whole,'contrast'),1800));
  const followup:TextBlock[]=[...initial];
  if (shouldContinue() && improved.length) {
    const x=column.left;
    const width=Math.min(1-x,column.right-x+.004);
    const start=Math.max(0,column.top-.045);
    for(let y=start;y<column.bottom;y+=.245){
      if(!shouldContinue())break;
      const region={x,y,width,height:Math.min(.28,1-y)};
      for(const mode of ['contrast','enlarged'] as const){
        if(!shouldContinue())break;
        followup.push(...menuTextBlocks(await predict(model,await cropPhoto(file,region,mode),900,region)));
      }
    }
  }
  const lines=layoutPriceColumn(improved,column,followup);
  const priced=lines.filter(line=>!sourceNoise.test(line.text) && findPrice(line.text)).length;
  return priced >= column.matches*.9 ? lines : [];
}

async function readVertical(model:BrowserOcr, file:File, frame:VerticalFrame, shouldContinue:()=>boolean) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,1500/Math.max(frame.width,frame.height));
    canvas.width=Math.round(frame.width*scale);
    canvas.height=Math.round(frame.height*scale);
    const context = canvas.getContext('2d');
    if (!context) return {blocks:[], alternate:[]};
    context.fillStyle='white';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.setTransform(scale,-scale*frame.horizontal,-scale*frame.vertical,scale,-scale*frame.left,-scale*frame.top);
    context.drawImage(bitmap,0,0);
    const blocks = await predict(model,canvas,1400);
    if (!shouldContinue()) return {blocks,alternate:[]};
    const alternate = await predict(model,file,1600).catch(()=>[]);
    return {blocks,alternate};
  } finally {
    bitmap.close();
  }
}

const photoResult = (lines:SourceLine[], kind:'photo'|'poster'|'deal'|'vertical') =>
  ({lines,kind,text:lines.map(line=>line.text).join('\n')});

export const recognizePhoto = (file: File, shouldContinue: () => boolean = () => true, onDetail?: (kind:'table'|'poster'|'vertical') => void) => serialize(async () => {
  if (!shouldContinue()) return photoResult([], 'photo');
  const [model,size] = await Promise.all([loadEngine(),measure(file)]);
  if (!shouldContinue()) return photoResult([], 'photo');
  const detected = await predict(model,file,960,whole,size);
  const deal = dealMenuLines(detected);
  const first = menuTextBlocks(detected);
  if (deal) return photoResult(deal, 'deal');
  const frame = findVerticalFrame(first,size);
  if (frame && shouldContinue()) {
    onDetail?.('vertical');
    const rectified = await readVertical(model,file,frame,shouldContinue).catch(()=>({blocks:[],alternate:[]}));
    const lines = verticalMenuLines(menuTextBlocks(rectified.blocks),frame,size,first,menuTextBlocks(rectified.alternate));
    if (lines) return photoResult(lines, 'vertical');
  }
  const column=findPriceColumn(first);
  const poster = (column?.matches ?? 0)<10 && looksLikePoster(first);
  if(column && !poster && shouldContinue()){
    const fallback=layoutPriceColumn(first,column);
    let lines=fallback;
    if(column.matches>=10){
      onDetail?.('table');
      const detailed=await readDenseTable(file,column,first,shouldContinue).catch(()=>[]);
      if(detailed.length)lines=detailed;
    }
    return photoResult(lines, 'photo');
  }
  let blocks = first;
  if (poster && shouldContinue()) {
    onDetail?.('poster');
    const detail: TextBlock[] = [];
    for (const slice of slices) {
      if (!shouldContinue()) break;
      detail.push(...await predict(model,await cropPhoto(file,slice),960,slice));
    }
    blocks = [...detail,...first];
  }
  const lines = poster ? posterLines(menuTextBlocks(blocks)) : horizontalMenuLines(blocks);
  return photoResult(lines, poster ? 'poster' : 'photo');
});

export const recognizeRegion = (original: Blob, region: Region) => serialize(async () => {
  const file = await cropPhoto(original,region);
  const blocks = menuTextBlocks(await predict(await loadEngine(),file,1280,region));
  const ordered = posterLines(blocks);
  return ordered.length ? ordered : horizontalMenuLines(blocks);
});
