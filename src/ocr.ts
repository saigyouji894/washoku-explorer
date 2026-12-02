import type { PaddleOCR } from '@paddleocr/paddleocr-js';

type Box = {text: string; poly: readonly (readonly number[])[]};
type BrowserOcr = Awaited<ReturnType<typeof PaddleOCR.create>>;
let engine: Promise<BrowserOcr> | undefined;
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

function menuLines(items: Box[]) {
  const boxes = items.map(item => {
    const x = Math.min(...item.poly.map(point => point[0]));
    const ys = item.poly.map(point => point[1]);
    const top = Math.min(...ys);
    const height = Math.max(...ys) - top;
    return {text:item.text, x, y:top + height / 2, height};
  }).sort((a,b) => a.y-b.y);
  const rows: {y:number; height:number; boxes:typeof boxes}[] = [];
  for (const box of boxes) {
    const row = rows.at(-1);
    if (row && Math.abs(box.y-row.y) < Math.min(row.height,box.height)*0.55) {
      row.boxes.push(box);
    } else {
      rows.push({y:box.y,height:box.height,boxes:[box]});
    }
  }
  return rows.map(row => row.boxes.sort((a,b) => a.x-b.x).map(box => box.text).join(' ')).join('\n');
}

export async function recognizePhoto(file: File) {
  const model = await loadEngine();
  const [prediction] = await model.predict(file, {
    textDetLimitSideLen:960,textDetLimitType:'max',textDetMaxSideLimit:960,
  });
  const items = prediction.items.slice();
  const dates = items.filter(item => /\d+\s*月\s*\d+\s*日/.test(item.text)).length;
  const tall = items.filter(item => {
    const xs = item.poly.map(point => point[0]);
    const ys = item.poly.map(point => point[1]);
    return Math.max(...ys)-Math.min(...ys) > 1.7 * (Math.max(...xs)-Math.min(...xs));
  }).length;
  const poster = items.length >= 22 && (dates >= 2 || tall >= 5);
  return {text:poster ? items.map(item => item.text).join('\n') : menuLines(items),poster};
}
