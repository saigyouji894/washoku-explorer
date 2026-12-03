import type { PaddleOCR } from '@paddleocr/paddleocr-js';
import type { Region } from './menuDocument';
import { joinRows,looksLikePoster,posterLines,type TextBlock } from './posterLayout';

type BrowserOcr = Awaited<ReturnType<typeof PaddleOCR.create>>;
let engine: Promise<BrowserOcr> | undefined;
let pending = Promise.resolve();

function loadEngine(): Promise<BrowserOcr> {
  if (!engine) {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    const asset = (name: string) => new URL('ocr/' + name, base).href;
    engine = import('@paddleocr/paddleocr-js').then(({PaddleOCR}) => PaddleOCR.create({
      textDetectionModelName:'PP-OCRv5_mobile_det',
      textDetectionModelAsset:{url:asset('det.tar')},
      textRecognitionModelName:'PP-OCRv5_mobile_rec',
      textRecognitionModelAsset:{url:asset('rec.tar')},
      ortOptions:{backend:'wasm',numThreads:1,wasmPaths:asset('ort/')},
    })).catch(error => { engine = undefined; throw error; });
  }
  return engine;
}

async function measure(file: Blob) {
  const bitmap = await createImageBitmap(file);
  try { return {width:bitmap.width,height:bitmap.height}; }
  finally { bitmap.close(); }
}

export async function cropPhoto(file: Blob, region: Region): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const x = Math.max(0,Math.floor(region.x*bitmap.width));
    const y = Math.max(0,Math.floor(region.y*bitmap.height));
    const width = Math.min(bitmap.width-x,Math.max(1,Math.round(region.width*bitmap.width)));
    const height = Math.min(bitmap.height-y,Math.max(1,Math.round(region.height*bitmap.height)));
    if (!width || !height) throw new Error('The cropped region is empty');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(bitmap,x,y,width,height,0,0,width,height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('Could not create image crop');
    return new File([blob],'selection.png',{type:'image/png'});
  } finally {
    bitmap.close();
  }
}

async function predict(model: BrowserOcr, file: File, max: number, source: Region = {x:0,y:0,width:1,height:1}): Promise<TextBlock[]> {
  const {width,height} = await measure(file);
  const [result] = await model.predict(file,{textDetLimitSideLen:max,textDetLimitType:'max',textDetMaxSideLimit:max});
  return (result?.items ?? []).flatMap(item => {
    const xs = item.poly.map(point => point[0]);
    const ys = item.poly.map(point => point[1]);
    const left = Math.max(0,Math.min(width,Math.min(...xs)));
    const top = Math.max(0,Math.min(height,Math.min(...ys)));
    const right = Math.max(0,Math.min(width,Math.max(...xs)));
    const bottom = Math.max(0,Math.min(height,Math.max(...ys)));
    if (!item.text.trim() || !(right > left && bottom > top)) return [];
    return [{text:item.text,confidence:item.score,region:{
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

const slices = [0,.285,.57].flatMap(y=>[0,.37].map(x=>({x,y,width:.63,height:.43})));

export const recognizePhoto = (file: File, shouldContinue: () => boolean = () => true, onDetail?: () => void) => serialize(async () => {
  if (!shouldContinue()) return {lines:[],poster:false,text:''};
  const model = await loadEngine();
  const first = await predict(model,file,960);
  const poster = looksLikePoster(first);
  let blocks = first;
  if (poster && shouldContinue()) {
    onDetail?.();
    const detail: TextBlock[] = [];
    for (const slice of slices) {
      if (!shouldContinue()) break;
      detail.push(...await predict(model,await cropPhoto(file,slice),960,slice));
    }
    blocks = [...detail,...first];
  }
  const lines = poster ? posterLines(blocks) : joinRows(blocks);
  return {lines,poster,text:lines.map(line => line.text).join('\n')};
});

export const recognizeRegion = (original: Blob, region: Region) => serialize(async () => {
  const file = await cropPhoto(original,region);
  const blocks = await predict(await loadEngine(),file,1280,region);
  const ordered = posterLines(blocks);
  return ordered.length ? ordered : joinRows(blocks);
});
