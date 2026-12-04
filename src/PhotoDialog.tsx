import { useEffect,useRef,useState } from 'react';
import { Modal } from './Modal';
import { PriceFields } from './MenuEditor';
import { readDishLine,type Dish,type Region,type Section } from './menuDocument';

type Props = { image:Blob; region?:Region; sections:Section[]; onClose:()=>void; onAdd:(dishes:Dish[],sectionId:string)=>void };
const complete = {x:0,y:0,width:1,height:1};
const targetBox = {x:.2,y:.2,width:.6,height:.45};
const clamp = (n:number,min=0,max=1) => Math.max(min,Math.min(max,n));

export function PhotoDialog({image,region,sections,onClose,onAdd}:Props) {
  const [url,setUrl] = useState('');
  const [selecting,setSelecting] = useState(false);
  const [selection,setSelection] = useState(region ?? targetBox);
  const [zoom,setZoom] = useState(!!region);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [preview,setPreview] = useState<Dish[]>([]);
  const [target,setTarget] = useState(sections.length===1 ? sections[0].id : '');
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{x:number;y:number}|null>(null);
  const mounted = useRef(true);

  useEffect(()=>{
    mounted.current=true;
    const objectUrl=URL.createObjectURL(image);
    setUrl(objectUrl);
    return ()=>{mounted.current=false;URL.revokeObjectURL(objectUrl);};
  },[image]);

  function drawRegion() {
    const source=img.current;
    const target=canvas.current;
    if (!source?.naturalWidth || !target || !region) return;
    const pad=.035;
    const x=Math.max(0,region.x-pad), y=Math.max(0,region.y-pad);
    const w=Math.min(1-x,region.width+2*pad), h=Math.min(1-y,region.height+2*pad);
    const sourceW=w*source.naturalWidth,sourceH=h*source.naturalHeight;
    const scale=Math.min(2,820/sourceW,820/sourceH);
    target.width=Math.max(1,Math.round(sourceW*scale));
    target.height=Math.max(1,Math.round(sourceH*scale));
    target.getContext('2d')?.drawImage(source,x*source.naturalWidth,y*source.naturalHeight,sourceW,sourceH,0,0,target.width,target.height);
  }

  useEffect(()=>{ if(zoom)drawRegion(); },[zoom,url]);

  function point(event:React.PointerEvent<HTMLDivElement>) {
    const box=event.currentTarget.getBoundingClientRect();
    return {x:clamp((event.clientX-box.x)/box.width),y:clamp((event.clientY-box.y)/box.height)};
  }

  function resize(key:keyof Region,value:number) {
    const max = key === 'x' ? 1-selection.width : key === 'y' ? 1-selection.height : key === 'width' ? 1-selection.x : 1-selection.y;
    setSelection({...selection,[key]:clamp(value/100,(key==='width'||key==='height') ? .01 : 0,max)});
  }

  async function recognize() {
    if(busy) return;
    setBusy(true);setMessage('正在识别选区…');setPreview([]);
    try {
      const {recognizeRegion} = await import('./ocr');
      const lines = await recognizeRegion(image,selection);
      if (!mounted.current) return;
      const found = lines.flatMap(line=>{
        const dish = readDishLine(line.text,'',line.region ?? selection);
        return dish ? [{...dish,portion:line.portion}] : [];
      });
      setPreview(found);
      setMessage(found.length ? '' : '这个区域没读到菜名，可以调整框选范围。');
    } catch {
      if (mounted.current) setMessage('选区识别未完成，请调整范围后重试。');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return <Modal label="菜单原图" onClose={onClose}>
    <div className="photo-tools">
      {region && <button type="button" className="quiet-link" onClick={()=>{setSelecting(false);setZoom(value=>!value);}}>{zoom?'查看整张':'查看菜品位置'}</button>}
      <button type="button" className="quiet-link" onClick={()=>{setZoom(false);setSelecting(value=>!value);}}>
        {selecting?'结束框选':'框选补识'}</button>
    </div>
    {zoom && <canvas aria-label="菜品位置放大图" className="photo-crop" ref={canvas}/>}
    {url && <div className={'whole-photo'+(selecting?' is-selecting':'')} hidden={zoom}
      onPointerDown={event=>{
        if(!selecting || busy || event.button!==0)return;
        event.currentTarget.setPointerCapture(event.pointerId); start.current=point(event);
      }}
      onPointerMove={event=>{
        if(!start.current || !selecting)return;
        const here=point(event),origin=start.current;
        const width=Math.abs(origin.x-here.x),height=Math.abs(origin.y-here.y);
        if(width>.01 && height>.01) setSelection({x:Math.min(origin.x,here.x),y:Math.min(origin.y,here.y),width,height});
      }}
      onPointerUp={()=>{start.current=null;}} onPointerCancel={()=>{start.current=null;}}>
      <img ref={img} src={url} alt="上传的菜单原图" onLoad={drawRegion} draggable={false}/>
      {(selecting||region) && <span className="photo-marker" aria-hidden="true" style={(()=>{
        const box=selecting?selection:(region ?? complete);
        return {left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'};
      })()} />}
    </div>}
    {selecting && <div className="crop-tools">
      <p className="muted small">框住菜名和它的标价，或用下方百分比调整选区。</p>
      <div className="crop-coordinates">
        {([['x','左'],['y','上'],['width','宽'],['height','高']] as const).map(([key,label])=><label key={key}>{label} %
          <input type="number" min={key==='width'||key==='height'?1:0} max={100} value={Math.round(selection[key]*100)}
            onChange={event=>resize(key,Number(event.target.value))} /></label>)}
      </div>
      <button type="button" className="solid-button" disabled={busy} onClick={()=>void recognize()}>识别这一区域</button>
    </div>}
    {message && <p role="status" className="muted">{message}</p>}
    {!!preview.length && <section className="crop-preview">
      <h3>补识预览</h3>
      {preview.map(dish=><div className="crop-preview-item" key={dish.id}>
        <label>菜名<input value={dish.name} onChange={event=>setPreview(rows=>rows.map(row=>row.id===dish.id?{...row,name:event.target.value}:row))}/></label>
        <PriceFields price={dish.price} onChange={price=>setPreview(rows=>rows.map(row=>row.id===dish.id?{...row,price}:row))}/>
        <button type="button" className="text-link" onClick={()=>setPreview(rows=>rows.filter(row=>row.id!==dish.id))}>移除这条</button>
      </div>)}
      {sections.length>1 && <label>加入区块<select value={target} onChange={event=>setTarget(event.target.value)}>
        <option value="">选择区块</option>{sections.map(section=><option key={section.id} value={section.id}>{section.title}</option>)}
      </select></label>}
      <button type="button" className="solid-button" disabled={(sections.length>1 && !target) || !preview.some(dish=>dish.name.trim())}
        onClick={()=>onAdd(preview.filter(dish=>dish.name.trim()).map(dish=>({...dish,name:dish.name.trim()})),target)}>加入菜单</button>
    </section>}
  </Modal>;
}
